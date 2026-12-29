import { ApiError, serverApi } from "./server-api";

export type MediaKind = "image" | "clip" | "voice";
export type ItemMedia = {
  id: string;
  assetVersionId: string;
  itemId: string;
  kind: MediaKind;
  fileName: string;
  sha256: string;
  state: "uploading" | "processing" | "ready" | "failed" | "cancelled" | "expired";
  metadata: { width: number; height: number; duration: number; alpha: boolean; sourceWidth?: number; sourceHeight?: number };
  playbackUrl: string;
  thumbnailUrl: string | null;
  originalUrl: string;
  jobId: string | null;
  error: string | null;
  workerAvailable?: boolean;
};
type UploadStatus = {
  id: string;
  assetVersionId: string;
  offset: number;
  byteLength: number;
  state: ItemMedia["state"];
  targetChanged: boolean;
  uploadUrl: string;
};

export class MediaUploadCancelled extends DOMException {
  constructor() {
    super("The upload was cancelled.", "AbortError");
  }
}

export class MediaUploadCancellationError extends Error {
  constructor(cause: unknown) {
    super("Could not confirm cancellation on the server. Choose the same file to resume the upload.", { cause });
  }
}

export class MediaProcessingPending extends Error {
  constructor(workerAvailable: boolean) {
    super(workerAvailable
      ? "The file was uploaded and is still processing. Retry the import to check its progress."
      : "The file was uploaded. The media worker is unavailable. Retry the import when processing resumes.");
    this.name = "MediaProcessingPending";
  }
}

const uploadSessions = "/api/v1/assets/upload-sessions";

async function cancelPendingUpload(upload: UploadStatus, actorId: string, signal: AbortSignal) {
  if (upload.state !== "uploading") return upload.state;
  const path = `${uploadSessions}/${encodeURIComponent(upload.id)}`;
  try {
    await serverApi.request(path, { method: "DELETE", actorId, signal });
    return "cancelled";
  } catch (error) {
    // Finalization can win the race, or the cancellation response can be lost.
    const current = await serverApi.request<UploadStatus>(path, { signal }).catch(() => null);
    if (current && current.state !== "uploading") return current.state;
    throw error;
  }
}

export function getItemMedia(id: string, signal?: AbortSignal) {
  return serverApi.request<ItemMedia>(`/api/v1/assets/${encodeURIComponent(id)}`, { signal });
}

const verifiedPrefix = "khp.media.verified.";
export function confirmMediaAttached(ids: Iterable<string>) {
  const attached = new Set(ids);
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(verifiedPrefix) && attached.has(localStorage.getItem(key) || "")) localStorage.removeItem(key);
    }
  } catch { /* Browser storage is optional. */ }
}

export function waitForMedia(signal?: AbortSignal, ms = 800) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => { clearTimeout(timer); reject(signal?.reason); };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function acceptedOffset(url: string, signal?: AbortSignal) {
  const result = await fetch(url, { method: "HEAD", headers: { "Tus-Resumable": "1.0.0" }, credentials: "same-origin", cache: "no-store", signal });
  const offset = result.headers.get("Upload-Offset");
  if (!result.ok || offset === null || !/^\d+$/.test(offset))
    throw new Error(`Could not resume this transfer (HTTP ${result.status}).`);
  return Number(offset);
}

export async function uploadItemMedia(
  itemId: string, kind: MediaKind, file: File, expectedRevision: number, targetId?: string,
  signal?: AbortSignal, actorId?: string, progress?: (message: string) => void,
) {
  signal?.throwIfAborted();
  actorId ??= (await serverApi.request<{ id: string }>("/api/v1/me", { signal })).id;
  progress?.(`Checking ${file.name}…`);
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  signal?.throwIfAborted();
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const verifiedKey = verifiedPrefix + JSON.stringify([actorId, itemId, kind, file.name, sha256]);
  function matches(media: ItemMedia) {
    return media.itemId === itemId && media.kind === kind && media.sha256 === sha256 && media.fileName === file.name;
  }
  async function playback(id: string, retry: boolean) {
    progress?.(`Preparing ${file.name} for playback…`);
    const deadline = AbortSignal.timeout(120000);
    const waiting = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      let media = await getItemMedia(id, waiting);
      if (!matches(media)) return null;
      if (media.state === "failed" && retry && media.jobId) {
        if (media.workerAvailable === false) throw new MediaProcessingPending(false);
        await serverApi.request(`/api/v1/jobs/${media.jobId}/retry`, { signal: waiting, actorId, method: "POST" });
        media = await getItemMedia(id, waiting);
      }
      while (media.state === "processing") {
        if (media.workerAvailable === false) throw new MediaProcessingPending(false);
        await waitForMedia(waiting);
        media = await getItemMedia(id, waiting);
      }
      if (media.state !== "ready") throw new Error(media.error || "Media processing failed. Select the file again to retry.");
      return media;
    } catch (error) {
      signal?.throwIfAborted();
      if (deadline.aborted) throw new MediaProcessingPending(true);
      throw error;
    }
  }
  let verifiedId: string | null = null;
  try { verifiedId = localStorage.getItem(verifiedKey); } catch { /* Browser storage is optional. */ }
  if (verifiedId) {
    try {
      const prior = await playback(verifiedId, true);
      if (prior) return prior;
    } catch (error) { if (!(error instanceof ApiError) || error.status !== 404) throw error; }
    try {
      if (localStorage.getItem(verifiedKey) === verifiedId) localStorage.removeItem(verifiedKey);
    } catch { /* Browser storage is optional. */ }
  }
  signal?.throwIfAborted();
  const key = "khp.media.resume." + JSON.stringify([actorId, itemId, kind, targetId, file.name, sha256]);
  const currentRevision = expectedRevision;
  let operationId = crypto.randomUUID() as string;
  let resumed = false;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (typeof saved?.operationId === "string" && Number.isSafeInteger(saved?.revision)) {
      operationId = saved.operationId;
      expectedRevision = saved.revision;
      resumed = true;
    }
    localStorage.setItem(key, JSON.stringify({ operationId, revision: expectedRevision }));
  } catch { /* Storage-disabled browsers can resume the current transfer in memory. */ }
  const forget = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved?.operationId === operationId) localStorage.removeItem(key);
    } catch { /* Browser storage is optional. */ }
  };
  const rememberVerified = (id: string) => {
    try {
      localStorage.setItem(verifiedKey, id);
      forget();
    } catch { /* Browser storage is optional. */ }
  };
  const options = { signal, actorId };
  const reserve = (reservationSignal?: AbortSignal) => serverApi.request<UploadStatus | null>(uploadSessions, {
    signal: reservationSignal, actorId, method: "POST",
    body: { operationId, itemId, kind, fileName: file.name, byteLength: file.size, sha256, expectedRevision, targetId },
  });
  let upload: UploadStatus | null = null;
  try {
    upload = await reserve(signal);
    signal?.throwIfAborted();
    if (upload?.state === "expired") {
      forget();
      operationId = crypto.randomUUID();
      expectedRevision = currentRevision;
      resumed = false;
      try {
        localStorage.setItem(key, JSON.stringify({ operationId, revision: expectedRevision }));
      } catch { /* Browser storage is optional. */ }
      upload = await reserve(signal);
    }
    if (!upload) throw new Error("The server did not return the upload reservation. Choose the file again to resume.");
    if (upload.state === "cancelled") { forget(); throw new Error("This upload was cancelled. Choose the file again."); }
    if (upload.state === "expired") throw new Error("This upload expired. Choose the file again to restart.");
    if (upload.state === "uploading") {
      const url = "/uploads/" + encodeURIComponent(upload.id);
      let offset = await acceptedOffset(url, signal);
      const { token } = await serverApi.request<{ token: string }>("/auth/csrf", { signal });
      let attempts = 0;
      while (offset < file.size) {
        const end = Math.min(offset + 4 * 1024 * 1024, file.size);
        const headers = { "Content-Type": "application/offset+octet-stream", "Tus-Resumable": "1.0.0",
          "Upload-Offset": String(offset), "X-CSRF-Token": token, "X-KHP-Actor": actorId };
        try {
          const response = await fetch(url, { method: "PATCH", headers, body: file.slice(offset, end), credentials: "same-origin", signal });
          if (!response.ok) {
            const detail = await response.json().catch(() => ({}));
            throw new ApiError(response.status, detail.code || "", detail.message || detail.error || "The upload was interrupted.");
          }
          if (response.headers.get("Upload-Offset") !== String(end)) throw new Error("The server returned an unexpected file offset.");
          offset = end;
          attempts = 0;
          progress?.(`Uploaded ${Math.floor(100 * offset / file.size)}% of ${file.name}`);
        } catch (error) {
          signal?.throwIfAborted();
          if (++attempts > 3 || (!(error instanceof TypeError) && !(error instanceof ApiError && [409, 429].includes(error.status)))) throw error;
          await waitForMedia(signal, attempts * 500);
          offset = await acceptedOffset(url, signal);
        }
      }
      signal?.throwIfAborted();
      const finalized = await serverApi.request<UploadStatus | null>(`${uploadSessions}/${upload.id}/finalize`, { ...options, method: "POST" });
      upload = { ...upload, state: finalized?.state ?? "processing" };
    }
    rememberVerified(upload.assetVersionId);
    signal?.throwIfAborted();
    const media = await playback(upload.assetVersionId, resumed);
    if (!media) throw new Error("The saved upload does not match the selected file.");
    return media;
  } catch (error) {
    const reason = signal?.reason;
    if (!(reason instanceof MediaUploadCancelled)) throw error;
    // A lost reservation response can still leave a session. Recover its ID with the same operation.
    const cleanup = AbortSignal.timeout(15000);
    try {
      upload ??= await reserve(cleanup).catch((cause) => {
        // The first reservation can commit while the replay is attempting to insert the same operation.
        if (cause instanceof ApiError && cause.status === 409) return reserve(cleanup);
        throw cause;
      });
      if (!upload) throw new Error("The upload reservation is unavailable.");
      const state = await cancelPendingUpload(upload, actorId, cleanup);
      if (["ready", "processing", "failed"].includes(state)) rememberVerified(upload.assetVersionId);
      if (state === "cancelled" || state === "expired") forget();
    } catch (cause) {
      throw new MediaUploadCancellationError(cause);
    }
    throw reason;
  }
}
