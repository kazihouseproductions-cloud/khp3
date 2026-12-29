import type { Project } from "./types";
export const defaultToolKeys = {
  select: "A",
  blade: "B",
  slip: "S",
  hand: "H",
  range: "R",
  snap: "N",
};
export function toolKeys(project: Project) {
  return {
    ...defaultToolKeys,
    ...((project.workspaceSettings?.editKeys as Partial<
      typeof defaultToolKeys
    >) || {}),
  };
}
