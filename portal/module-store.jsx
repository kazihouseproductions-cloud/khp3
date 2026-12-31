// @ts-check
import { useEffect, useRef, useState } from "react";
import { collectionRoute } from "./workspace-navigation.mjs";
import { groupKinds, groupQuery, groupViews } from "./module-groups.mjs";
import { openWorkspace } from "./qboard-store.mjs";
import {
  editorRequest,
  moduleQuery,
  updateCatalog,
  visibleLocal,
} from "./module-model.mjs";
import { use, Btn, Empty } from "./shared";

export function useModuleCatalog(d) {
  const namespace = d
    ? "khp/modules/v1/" + (d.deployed ? "protected/" + d.user : "preview")
    : "";
  const [db, set] = useState(null),
    [error, warn] = useState(""),
    store = useRef(null);
  useEffect(() => {
    if (!namespace) return;
    let live = true,
      instance;
    set(null);
    const refresh = async () => {
      try {
        const data = await instance.transact();
        if (live) {
          set(data);
          warn("");
        }
      } catch {
        if (live)
          warn("Browser storage is unavailable. Personal files cannot load.");
      }
    };
    openWorkspace(namespace, refresh)
      .then((connection) => {
        if (!live) {
          connection.close();
          return;
        }
        instance = connection;
        store.current = connection;
        refresh();
      })
      .catch(() => {
        if (live)
          warn("Browser storage is unavailable. Personal files cannot load.");
      });
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      instance?.close();
      store.current = null;
    };
  }, [namespace]);
  async function save(change) {
    if (!store.current) throw Error("Browser storage is unavailable.");
    set(await store.current.transact((old) => updateCatalog(old, d, change)));
  }
  return { db, error, save, namespace, read: () => store.current?.transact() };
}

async function upload(blob) {
  if (!(blob instanceof Blob) || blob.size > 96 * 1024 * 1024)
    throw Error("Choose a file under 96 MB.");
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("Cannot read this file."));
    reader.readAsDataURL(blob);
  });
  return { url, name: blob instanceof File ? blob.name : "Attachment" };
}

// The standalone editor uses the same UI as project editors. Only the active,
// same-origin frame receives a response. No standalone request goes to Portal.
export function ModuleStudio() {
  const app = use(),
    { d, pid, tab, go, modules } = app;
  const current = useRef(app);
  current.current = app;
  const frame = useRef(null),
    [ready, setReady] = useState(false),
    [failure, setFailure] = useState("");
  const file = visibleLocal(modules.db, d, pid);
  const [extra, select] = useState(null);
  const namespace = modules.namespace;
  useEffect(() => {
    if (!file) return;
    let live = true,
      documents;
    async function receive(event) {
      if (
        !live ||
        event.source !== frame.current?.contentWindow ||
        event.origin !== location.origin
      )
        return;
      const { modules, d, go } = current.current;
      const data = event.data;
      if (data === "khp:close") return go(...collectionRoute(file.tool, file.scope));
      if (data?.type === "khp:navigate") {
        const params = data.params;
        if (params.groupView && params.project === pid &&
            groupViews(file.tool).includes(params.groupView)) {
          select(null);
          return go("Module",pid,params.groupView);
        }
        const target = params.module === "writer" ? params.script : params.flow;
        if (target && target !== pid && visibleLocal(modules.db, d, target))
          return go("Module", target);
        select(params);
        return;
      }
      if (data?.type !== "khp:module" || !event.ports[0]) return;
      const port = event.ports[0];
      try {
        const record = visibleLocal(await modules.read(), d, pid);
        if (!record) throw Error("Access to this module has changed.");
        const { api, body, kind } = data;
        let result;
        if (api === "media" || api === "copy") {
          if (record.owner !== d.user && record.grants[d.user] !== "Editor")
            throw Error("Edit access required.");
          if (api === "media") result = await upload(body);
          else {
            const id = crypto.randomUUID();
            const copy = {
              ...record,
              id,
              name: body.title,
              scope: "General",
              parent: "",
              tool: kind === "writer" ? "Cutroom" : "SceneFlow",
            };
            const dest = await openWorkspace(namespace + "/" + id, () => {});
            try {
              await dest.transact(() => ({
                [kind]: { revision: 0, data: body.data },
              }));
              await modules.save({ action: "new", file: copy });
            } finally {
              dest.close();
            }
            result = { id };
          }
        } else if (body) {
          await documents.transact((previous) => {
            const change = editorRequest(previous, d, record, {
              api,
              body,
              kind,
            });
            result = change.result;
            return change.next || previous;
          });
        } else
          result = editorRequest(await documents.transact(), d, record, {
            api,
            kind,
            body: null,
          }).result;
        port.postMessage({ status: 200, result });
      } catch (err) {
        port.postMessage({
          status: err.status || 400,
          result: { error: err.message },
        });
      } finally {
        port.close();
      }
    }
    openWorkspace(namespace + "/" + pid, () => {})
      .then((connection) => {
        if (!live) {
          connection.close();
          return;
        }
        documents = connection;
        window.addEventListener("message", receive);
        setReady(true);
      })
      .catch(() =>
        setFailure("Unable to open this module in browser storage."),
      );
    return () => {
      live = false;
      window.removeEventListener("message", receive);
      documents?.close();
    };
  }, [pid, namespace, !!file, file?.scope, file?.grants?.[d.user]]);
  const error =
    failure ||
    modules.error ||
    (modules.db && !file ? "Module unavailable for this account." : "");
  if (error)
    return (
      <Empty>
        <p role="alert">{error}</p>
        <Btn onClick={() => go("Cutroom")}>Cutroom</Btn>
        <Btn onClick={() => go("SceneFlow")}>SceneFlow</Btn>
      </Empty>
    );
  if (!ready || !file)
    return (
      <div role="status" className="loading">
        Opening file…
      </div>
    );
  const query = new URLSearchParams({
    ...(extra || (groupViews(file.tool).includes(tab)
       ? groupQuery(file.tool, tab)
       : moduleQuery(file.tool))),
    ...(groupKinds.includes(file.tool) ? {moduleGroup: file.tool} : {}),
    ...(!extra && groupViews(file.tool).includes(tab) ? {groupView: tab} : {}),
    as: d.user,
    localModule: pid,
    project: pid,
    scope: "p/" + pid,
    script: pid,
    flow: pid,
  });
  return (
    <iframe
      key={file.grants[d.user] || "Owner"}
      className="moduleStudio"
      title={file.tool + " · " + file.name}
      ref={frame}
      src={"/?" + query}
    />
  );
}

// Mount a local Studio shell using the existing frontend assets. A regular
// Portal tab, including a copied link, always enters through PortalEntry.
export function mountLocalEditor() {
  const params = new URLSearchParams(location.search);
  if (
    window.parent === window ||
    !params.get("localModule") ||
    params.get("localModule") !== params.get("project")
  )
    return false;
  document.querySelector('link[href="/main.css"]')?.remove();
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/studio.css";
  document.head.append(css);
  document.body.innerHTML =
    '<aside id="side"></aside><main><header><span><b>KHP Portal</b><span id="crumb">Studio</span></span><div><button id="bell"></button><button id="profile"></button></div></header><div id="view"></div></main><nav id="mobile"></nav><dialog id="modal"></dialog><div id="toast" role="status"></div>';
  const script = document.createElement("script");
  script.src = "/studio.js";
  script.onerror = () => {
    document.getElementById("view").textContent =
      "The editor could not load. Reload this tab to retry.";
  };
  document.body.append(script);
  return true;
}
