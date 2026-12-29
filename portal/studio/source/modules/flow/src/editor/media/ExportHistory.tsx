import { ApiError, errorText } from "@khp/platform/server-api";
import { Download, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  type ExportPage,
  exportStatus,
  listExports,
  retryExport,
} from "./sceneExports";

export default function ExportHistory({
  projectId,
  actorId,
  onClose,
}: {
  projectId: string;
  actorId: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [cursors, setCursors] = useState<string[]>([]);
  const before = cursors.at(-1);
  const [page, setPage] = useState<ExportPage | null>(null);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState("");
  const busy = useRef(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    let loading = false;
    async function refresh() {
      if (loading || busy.current || document.hidden) return;
      loading = true;
      try {
        const result = await listExports(projectId, controller.signal, before);
        if (!controller.signal.aborted && !busy.current) {
          setPage(result);
          setError("");
        }
      } catch (cause) {
        if (!controller.signal.aborted && !busy.current) {
          if (
            cause instanceof ApiError &&
            [401, 403, 404].includes(cause.status)
          )
            setPage(null);
          setError(errorText(cause));
        }
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 2000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      request.current = null;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [before, projectId]);

  async function retry(id: string) {
    const controller = request.current;
    if (!controller || busy.current) return;
    busy.current = true;
    setRetrying(id);
    setError("");
    try {
      const result = await retryExport(id, actorId, controller.signal);
      if (!controller.signal.aborted)
        setPage(
          (current) =>
            current && {
              ...current,
              items: current.items.map((item) =>
                item.id === result.id ? result : item,
              ),
            },
        );
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof ApiError && [401, 403, 404].includes(cause.status))
          setPage(null);
        setError(errorText(cause));
      }
    } finally {
      busy.current = false;
      if (!controller.signal.aborted) setRetrying("");
    }
  }
  function changePage(cursors: string[]) {
    setPage(null);
    setError("");
    setCursors(cursors);
  }

  return (
    <dialog
      ref={dialog}
      className="sf-dialog sf-exports"
      aria-labelledby={title}
      onCancel={onClose}
    >
      <div className="sf-dialog-title">
        <h2 id={title}>Export history</h2>
        <button
          type="button"
          aria-label="Close export history"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <output>Loading exports…</output>}
      {page && !page.items.length && <p>No exports on this page.</p>}
      {page && (
        <ul aria-label="Exports">
          {page.items.map((job) => (
            <li key={job.id}>
              <span>
                <strong>
                  {job.mode === "selected" ? "Selected clips" : "Full video"}
                </strong>
                <small>
                  Revision {job.revision} ·{" "}
                  {new Date(job.createdAt).toLocaleString()}
                </small>
                <small>
                  <output>{exportStatus(job)}</output>
                </small>
              </span>
              {job.state === "failed" && (
                <button
                  type="button"
                  disabled={!!retrying}
                  onClick={() => void retry(job.id)}
                >
                  {retrying === job.id ? "Retrying…" : "Retry export"}
                </button>
              )}
              {job.state === "ready" && (
                <div className="sf-export-downloads">
                  {job.outputs.map((file) => (
                    <a
                      key={file.url}
                      href={file.url}
                      download={file.fileName}
                      title={file.fileName}
                    >
                      <Download size={14} aria-hidden="true" /> {file.fileName}
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {(before || page?.nextBefore) && (
        <nav className="sf-export-pages" aria-label="Export history pages">
          {before && (
            <button
              type="button"
              disabled={!!retrying}
              onClick={() => changePage(cursors.slice(0, -1))}
            >
              Newer exports
            </button>
          )}
          {page?.nextBefore && (
            <button
              type="button"
              disabled={!!retrying}
              onClick={() => {
                if (page.nextBefore) changePage([...cursors, page.nextBefore]);
              }}
            >
              Older exports
            </button>
          )}
        </nav>
      )}
    </dialog>
  );
}
