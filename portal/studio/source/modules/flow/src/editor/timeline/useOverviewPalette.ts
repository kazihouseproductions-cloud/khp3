import { errorText, serverApi } from "@khp/platform/server-api";
import { useCallback, useEffect, useRef, useState } from "react";
import { projectsUrl } from "../../lib/scene-server";
import type { Version } from "../project/types";

export type PaletteCategory = "scene" | "stage" | "uploader";
export type Colors = Record<string, string>;
const paletteSaveDelay = 500;
export function uploaderLabel(version?: Version) {
  return version?.author?.trim() || "Unknown uploader";
}
export function uploaderKey(version?: Version) {
  return version?.authorId || uploaderLabel(version);
}

export function useOverviewPalette(
  projectId: string | undefined,
  actorId: string | undefined,
) {
  const url = projectId && `${projectsUrl}/${projectId}/overview-palette`;
  const [colors, setColors] = useState<Colors>({});
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    url ? "loading" : "ready",
  );
  const [error, setError] = useState("");
  const saved = useRef<Colors>({});
  const writes = useRef(Promise.resolve());
  const pending = useRef(new Map<string, symbol>());
  const scheduled = useRef(
    new Map<string, { timer: number; save: () => void }>(),
  );
  const life = useRef<AbortSignal | null>(null);

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!url) return;
      try {
        const values = await serverApi.request<Colors>(url, { signal });
        if (signal.aborted) return;
        saved.current = values;
        setColors(values);
        setStatus("ready");
      } catch {
        if (!signal.aborted) setStatus("failed");
      }
    },
    [url],
  );

  useEffect(() => {
    const controller = new AbortController();
    life.current = controller.signal;
    void load(controller.signal);
    const queued = scheduled.current;
    return () => {
      for (const { timer, save } of queued.values()) {
        window.clearTimeout(timer);
        save();
      }
      controller.abort();
    };
  }, [load]);

  function change(category: PaletteCategory, key: string, color: string) {
    if (status !== "ready") return;
    const field = `${category}:${key}`;
    setError("");
    setColors((values) => ({ ...values, [field]: color }));
    const signal = life.current;
    if (!url || !signal) return;
    const ticket = Symbol();
    pending.current.set(field, ticket);
    const save = () => {
      scheduled.current.delete(field);
      writes.current = writes.current.then(async () => {
        if (pending.current.get(field) !== ticket) return;
        try {
          const result = await serverApi.request<{ color: string }>(url, {
            method: "PUT",
            actorId,
            body: { category, key, color },
          });
          if (!signal.aborted)
            saved.current = { ...saved.current, [field]: result.color };
        } catch (cause) {
          if (signal.aborted || pending.current.get(field) !== ticket) return;
          setColors((values) => {
            const next = { ...values };
            const previous = saved.current[field];
            if (previous) next[field] = previous;
            else delete next[field];
            return next;
          });
          setError(errorText(cause));
        } finally {
          if (pending.current.get(field) === ticket)
            pending.current.delete(field);
        }
      });
    };
    const previous = scheduled.current.get(field);
    if (previous) window.clearTimeout(previous.timer);
    scheduled.current.set(field, {
      timer: window.setTimeout(save, paletteSaveDelay),
      save,
    });
  }

  return {
    colors,
    status,
    error,
    change,
    retry: () => {
      const signal = life.current;
      if (!signal) return;
      setStatus("loading");
      void load(signal);
    },
  };
}
