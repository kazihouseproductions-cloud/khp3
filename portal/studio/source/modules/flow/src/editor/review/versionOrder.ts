import type { Project, Version } from "../project/types";
import { stageDefinitions } from "../project/workflow.ts";

export function newestVersions(versions: Version[]) {
  return versions.map((version, index) => ({ version, index })).sort((a, b) => b.version.created - a.version.created || b.index - a.index);
}

export function groupedVersions(project: Project, versions: Version[]) {
  const stages = stageDefinitions(project).map((stage) => stage.id);
  const ordered = newestVersions(versions);
  for (const { version } of ordered) if (!stages.includes(version.stage)) stages.push(version.stage);
  return stages.reverse().map((stage) => ({ stage, versions: ordered.filter((entry) => entry.version.stage === stage) })).filter((group) => group.versions.length);
}

export function comparisonPair(versions: Version[], shownId: string, clickedId?: string): [string, string] | undefined {
  const shown = versions.find((version) => version.id === shownId) ?? newestVersions(versions)[0]?.version;
  if (!shown || versions.length < 2) return;
  const other = clickedId && clickedId !== shown.id ? versions.find((version) => version.id === clickedId) : newestVersions(versions).find(({ version }) => version.id !== shown.id)?.version;
  return other ? [other.id, shown.id] : undefined;
}
