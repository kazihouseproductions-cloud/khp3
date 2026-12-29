import { backendEnabled, errorText, serverApi } from "@khp/platform/server-api";
import { useCallback, useEffect, useRef, useState } from "react";

type Reply = {
  id: string;
  conversationId: string;
  authorName: string;
  text: string;
  sequence: number;
  createdAt: string;
  attachments?: { id: string; fileName: string; downloadUrl: string }[];
};
type Page = { items: Reply[]; hasMore: boolean };
export function useServerReplies(
  id: string,
  actorId: string,
  open: boolean,
  notify: (message: string) => void,
) {
  const url = "/api/v1/sceneflow/feedback/" + id + "/replies";
  const [items, setItems] = useState<Reply[]>([]);
  const [hasMore, setMore] = useState(false);
  const messages = useRef<Reply[]>([]);
  const generation = useRef(0);
  const merge = useCallback((newer: Reply[]) => {
    const byId = new Map(
      [...messages.current, ...newer].map((item) => [item.id, item]),
    );
    messages.current = [...byId.values()].sort(
      (a, b) => a.sequence - b.sequence,
    );
    setItems(messages.current);
  }, []);
  useEffect(() => {
    if (!backendEnabled || !open) return;
    const ticket = ++generation.current;
    let running = false;
    let opened = false;
    async function read() {
      if (running) return;
      running = true;
      try {
        const latest = messages.current.at(-1)?.sequence;
        const page = await serverApi.request<Page>(
          url + (opened && latest ? "?after=" + latest : ""),
        );
        if (ticket !== generation.current) return;
        merge(page.items);
        if (!opened) {
          setMore(page.hasMore);
          opened = true;
          const last = page.items.at(-1);
          if (last)
            await serverApi.request(url + "/read", {
              method: "PUT",
              actorId,
              body: { throughSequence: last.sequence },
            });
        }
      } catch (cause) {
        if (ticket === generation.current) notify(errorText(cause));
      } finally {
        running = false;
      }
    }
    void read();
    const timer = window.setInterval(() => {
      if (!document.hidden) void read();
    }, 5000);
    window.addEventListener("online", read);
    window.addEventListener("khp:server-changes", read);
    return () => {
      generation.current++;
      window.clearInterval(timer);
      window.removeEventListener("online", read);
      window.removeEventListener("khp:server-changes", read);
    };
  }, [open, actorId, url, merge, notify]);
  async function older() {
    const first = messages.current[0];
    if (!first) return;
    const ticket = generation.current;
    try {
      const page = await serverApi.request<Page>(
        url + "?before=" + first.sequence,
      );
      if (ticket !== generation.current) return;
      merge(page.items);
      setMore(page.hasMore);
    } catch (cause) {
      notify(errorText(cause));
    }
  }
  async function send(clientMessageId: string, text: string) {
    const message = await serverApi.request<Reply>(url, {
      method: "POST",
      actorId,
      body: { clientMessageId, text },
    });
    merge([message]);
  }
  return { items, hasMore, older, send };
}
