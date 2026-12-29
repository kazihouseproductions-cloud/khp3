import { serverApi } from "@khp/platform/server-api";

export const projectsUrl = "/api/v1/sceneflow/projects";
export interface ServerProject {
  id: string;
  title: string;
  creatorId: string;
  revision: number;
  lifecycle: "standalone" | "connected" | "detached";
  sectionId: string | null;
  createdAt: string;
  updatedAt: string;
  shotCount: number;
  thumbnailUrl: string | null;
}
type MediaScope = { projectId: string; revision: number; actorId: string };
let active: (() => MediaScope) | undefined;

export function bindMediaScope(scope: () => MediaScope) {
  active = scope;
  return () => {
    if (active === scope) active = undefined;
  };
}
export function mediaScope() {
  if (!active)
    throw new Error("Open the SceneFlow project before uploading media.");
  return active();
}
export function getProjects(signal?: AbortSignal) {
  return serverApi.request<ServerProject[]>(projectsUrl, { signal });
}
