import { waitForMedia } from "@khp/platform/media-client";
import { ApiError, serverApi } from "@khp/platform/server-api";
import { projectsUrl } from "../../lib/scene-server";

export type ExportJob = {
  id: string;
  mode: "full" | "selected";
  revision: number;
  createdAt: string;
  state: "queued" | "running" | "failed" | "ready";
  progress: number;
  error: string | null;
  outputs: Array<{ url: string; fileName: string }>;
};

export type ExportPage = { items: ExportJob[]; nextBefore: string | null };
const exportsPath = (projectId: string) =>
  `${projectsUrl}/${projectId}/exports`;

export function listExports(
  projectId: string,
  signal: AbortSignal,
  before?: string,
) {
  return serverApi.request<ExportPage>(
    exportsPath(projectId) +
      (before ? `?before=${encodeURIComponent(before)}` : ""),
    { signal },
  );
}

export function retryExport(id: string, actorId: string, signal: AbortSignal) {
  return serverApi.request<ExportJob>(`/api/v1/jobs/${id}/retry`, {
    method: "POST",
    actorId,
    signal,
  });
}

export function exportStatus(job: ExportJob) {
  if (job.state === "running") return `Rendering · ${job.progress}%`;
  if (job.state === "queued") return "Waiting for the media worker";
  if (job.state === "failed") return job.error || "The render failed.";
  return "Ready to download";
}

export async function exportSceneVideos(
  projectId: string,
  revision: number,
  actorId: string,
  selection: string[] | null,
  progress: (message: string) => void,
  signal: AbortSignal,
) {
  const body = {
    operationId: crypto.randomUUID(),
    expectedRevision: revision,
    mode: selection ? "selected" : "full",
    placementIds: selection,
  };
  const submit = () =>
    serverApi.request<ExportJob>(exportsPath(projectId), {
      method: "POST",
      actorId,
      signal,
      body,
    });
  let job: ExportJob;
  try {
    job = await submit();
  } catch (error) {
    // A lost response can leave an accepted job on the server.
    signal.throwIfAborted();
    if (
      !(
        error instanceof TypeError ||
        (error instanceof ApiError && error.status >= 500)
      )
    )
      throw error;
    await waitForMedia(signal, 400);
    job = await submit();
  }
  while (job.state === "queued" || job.state === "running") {
    progress(`${exportStatus(job)} · Revision ${job.revision}`);
    await waitForMedia(signal);
    job = await serverApi.request<ExportJob>(
      `/api/v1/sceneflow/exports/${job.id}`,
      { signal },
    );
  }
  if (job.state !== "ready") return job;
  for (const file of job.outputs) {
    const link = document.createElement("a");
    link.href = file.url;
    link.download = file.fileName;
    document.body.append(link);
    link.click();
    link.remove();
  }
  return job;
}
