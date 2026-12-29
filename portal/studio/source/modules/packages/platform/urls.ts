import type { App } from "./types";

const urls = {
  workspace: process.env.NEXT_PUBLIC_KHP_URL || "http://localhost:3000",
  moodboard: process.env.NEXT_PUBLIC_MOODBOARD_URL || "http://localhost:3001",
  sceneflow: process.env.NEXT_PUBLIC_SCENEFLOW_URL || "http://localhost:3002",
};

export function appUrl(app: App): string {
  if (
    process.env.NEXT_PUBLIC_KHP_PREVIEW_SAME_ORIGIN === "true" &&
    typeof window !== "undefined"
  ) {
    const configured = new URL(urls[app]);
    return new URL(
      configured.pathname + configured.search + configured.hash,
      window.location.origin,
    ).href;
  }
  return urls[app];
}

export function platformBridgeUrl(): URL {
  const workspace = new URL(appUrl("workspace"));
  workspace.pathname = workspace.pathname.replace(/\/+$/, "") + "/";
  workspace.search = "";
  workspace.hash = "";
  // Static export hosts may disagree about directory trailing slashes. Request
  // the actual emitted file so the bridge does not depend on a redirect chain.
  const endpoint = process.env.NEXT_PUBLIC_KHP_PREVIEW_SAME_ORIGIN === "true"
    ? "platform-bridge/index.html"
    : "platform-bridge";
  return new URL(endpoint, workspace);
}

export const newTabLink = { target: "_blank", rel: "noopener" } as const;

export function appLinkProps(currentApp: App, href: string) {
  const base = new URL(appUrl(currentApp));
  const destination = new URL(href, base);
  if (destination.origin !== base.origin) return newTabLink;

  const basePath = base.pathname.replace(/\/+$/, "");
  const matches = (path: string) =>
    destination.pathname === path || destination.pathname.startsWith(path + "/");
  const currentMatch = matches(basePath) ? basePath.length : -1;
  const otherApp = Object.keys(urls).some((app) => {
    if (app === currentApp) return false;
    const other = new URL(appUrl(app as App));
    const path = other.pathname.replace(/\/+$/, "");
    return other.origin === destination.origin && path.length > currentMatch && matches(path);
  });
  return otherApp ? newTabLink : undefined;
}

export async function navigateAfter(
  target: "_blank" | undefined,
  resolveHref: () => Promise<string>,
) {
  if (target !== "_blank") {
    window.location.assign(await resolveHref());
    return;
  }

  // Reserve a tab during the click, then detach it before any destination code can run.
  const tab = window.open("about:blank", "_blank");
  if (!tab) throw new Error("Allow a new tab to open and try again.");
  try {
    tab.opener = null;
    const href = await resolveHref();
    if (!tab.closed) tab.location.replace(href);
  } catch (cause) {
    tab.close();
    throw cause;
  }
}

export function publicAsset(path: string): string {
  return (process.env.NEXT_PUBLIC_BASE_PATH || "") + path;
}
