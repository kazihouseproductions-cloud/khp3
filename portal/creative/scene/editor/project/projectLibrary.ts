import type {
  DetachedSceneFlowProject,
  SectionConnection,
} from "@khp/platform/types";
import type { ProjectFile } from "./storage";

export function projectLibrary(
  files: ProjectFile[],
  connections: SectionConnection[],
  actorId: string,
  detachedProjects: DetachedSceneFlowProject[] = [],
) {
  const links = new Map(
    connections
      .filter((entry) => entry.app === "sceneflow")
      .map((entry) => [entry.itemId, entry]),
  );
  const byId = new Map(files.map((file) => [file.id, file]));
  const detached = new Map(
    detachedProjects
      .filter((entry) => !links.has(entry.projectId))
      .map((entry) => [entry.projectId, entry]),
  );
  const standalone = files.filter(
    (file) =>
      !file.id.startsWith("khp-section-") &&
      !links.has(file.id) &&
      !detached.has(file.id),
  );
  const all = [...standalone];
  const mine = standalone.filter(
    (file) => !file.creatorId || file.creatorId === actorId,
  );
  const shared: ProjectFile[] = standalone.filter(
    (file) => file.creatorId && file.creatorId !== actorId,
  );
  function addProject(id: string, title: string, createdBy?: string) {
    // A project may have lost its section before anyone opened it in this browser.
    const file = byId.get(id) ?? {
      id,
      title,
      shots: 0,
      thumbnails: [],
      updatedAt: 0,
    };
    all.push(file);
    if (createdBy === actorId) mine.push(file);
    else shared.push(file);
  }
  for (const link of links.values())
    addProject(link.itemId, link.itemTitle ?? link.sectionName, link.createdBy);
  for (const project of detached.values())
    addProject(project.projectId, project.title, project.createdBy);
  return { all, mine, shared, links, detached };
}
