"use client";

import { createPlatformClient } from "@khp/platform/client";
import { useSyncExternalStore } from "react";

export type * from "@khp/platform/types";
export { appUrl } from "@khp/platform/urls";

export const platform = createPlatformClient();
const connecting = () => "connecting" as const;
export function usePlatformStatus() {
  return useSyncExternalStore(
    platform.subscribe,
    platform.getStatus,
    connecting,
  );
}
const serverSnapshot = () => null;
export function usePlatform() {
  return useSyncExternalStore(
    platform.subscribe,
    platform.getSnapshot,
    serverSnapshot,
  );
}
