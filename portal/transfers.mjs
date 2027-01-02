// Use transport progress for browser transfers. Finishing the HTTP request
// body is separate from the server accepting a new file revision.
export function transferLabel(action, loaded, total) {
  const mb = (n) => (n / 1e6).toFixed(1) + " MB";
  if (!total) return action + " · " + mb(loaded);
  if (loaded >= total && action === "Uploading") return "Saving · " + mb(total);
  return action + " · " + Math.floor(loaded / total * 100) + "% · " +
    mb(loaded) + " of " + mb(total);
}

function indicator(action) {
  const id = "khp-transfers";
  let tray = document.getElementById(id);
  if (!tray) {
    tray = document.createElement("div");
    tray.id = id;
    tray.style.cssText = "position:fixed;z-index:2147483646;right:1rem;bottom:1rem;width:min(340px,90vw);pointer-events:none";
    document.body.append(tray);
  }
  const box = document.createElement("div");
  box.style.cssText = "padding:12px 16px;background:#172537;color:#fff;font:500 14px/1.5 system-ui;border-radius:10px;margin-top:8px;box-shadow:0 2px 15px #0003";
  const label = document.createElement("div");
  const bar = document.createElement("progress");
  bar.style.cssText = "width:100%;height:7px;accent-color:#56d6b0";
  bar.setAttribute("aria-label", action);
  label.textContent = action + "…";
  box.append(label, bar);
  tray.append(box);
  return {
    update({ loaded, total, lengthComputable }) {
      const known = lengthComputable && total > 0;
      label.textContent = transferLabel(action, loaded, known ? total : 0);
      if (known) {
        bar.max = total;
        bar.value = loaded;
      }
    },
    close() {
      box.remove();
      if (!tray.childElementCount) tray.remove();
    },
  };
}

export async function transfer(url, { body, headers, signal } = {}) {
  const target = new URL(url, location.href);
  if (target.origin !== location.origin) throw Error("Invalid transfer address.");
  signal?.throwIfAborted();
  const display = indicator(body ? "Uploading" : "Downloading");
  const xhr = new XMLHttpRequest();
  const abort = () => xhr.abort();
  try {
    return await new Promise((resolve, reject) => {
      xhr.open(body ? "POST" : "GET", target);
      xhr.responseType = "blob";
      xhr.timeout = 10 * 60 * 1000;
      for (const [name, value] of Object.entries(headers || {}))
        xhr.setRequestHeader(name, value);
      (body ? xhr.upload : xhr).onprogress = display.update;
      xhr.onload = () => {
        if (!xhr.status) return reject(Error("No response."));
        resolve(new Response(xhr.status === 204 ? null : xhr.response, {status: xhr.status}));
      };
      xhr.onabort = () => reject(new DOMException("Transfer cancelled.", "AbortError"));
      xhr.onerror = xhr.ontimeout = () => reject(Error("Transfer interrupted. Check the connection and retry."));
      signal?.addEventListener("abort", abort, {once:true});
      xhr.send(body);
    });
  } finally {
    signal?.removeEventListener("abort", abort);
    display.close();
  }
}

export async function downloadSmallFile(event, name, size, report) {
  // The browser streams large or unknown files to disk with its own progress UI.
  if (!size || size > 12 * 1024 ** 2 || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const link = event.currentTarget;
  if (link.dataset.saving) return;
  link.dataset.saving = "1";
  try {
    const result = await transfer(link.href);
    if (!result.ok) throw Error("File unavailable. Check access and retry.");
    const blob = await result.blob();
    if (blob.size !== size) throw Error("Incomplete download. Please retry.");
    const save = document.createElement("a");
    save.href = URL.createObjectURL(blob);
    save.download = name;
    save.click();
    setTimeout(() => URL.revokeObjectURL(save.href), 30000);
  } catch (error) {
    report(error.message);
  } finally {
    delete link.dataset.saving;
  }
}
