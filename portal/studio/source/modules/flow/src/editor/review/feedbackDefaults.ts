import type { Clip, Project } from "../project/types";
import { readShotWorkflow } from "../project/shotWorkflow.ts";

export type FeedbackDefaults = { assigneeId?: string; department?: string };

export const feedbackDepartments = [
  "Animation",
  "Art",
  "Editing",
  "Producer",
  "Camera",
  "Lighting",
  "Compositing",
];

export function normalizeFeedbackDefaults(value: unknown): FeedbackDefaults {
  if (!value || typeof value !== "object") return {};
  const input = value as Record<string, unknown>;
  return {
    ...(typeof input.assigneeId === "string" && input.assigneeId.trim()
      ? { assigneeId: input.assigneeId.trim() }
      : {}),
    ...(typeof input.department === "string" && input.department.trim()
      ? { department: input.department.trim().slice(0, 36) }
      : {}),
  };
}

export function readFeedbackDefaults(
  projectId: string,
  actorId: string,
): FeedbackDefaults {
  try {
    return normalizeFeedbackDefaults(
      JSON.parse(
        localStorage.getItem(
          `sceneflow.feedback-defaults.${projectId}.${actorId}`,
        ) ?? "null",
      ),
    );
  } catch {
    return {};
  }
}

export function saveFeedbackDefaults(
  projectId: string,
  actorId: string,
  defaults: FeedbackDefaults,
) {
  localStorage.setItem(
    `sceneflow.feedback-defaults.${projectId}.${actorId}`,
    JSON.stringify(normalizeFeedbackDefaults(defaults)),
  );
}

export function effectiveFeedbackDefaults(
  project: Project,
  clip: Clip | undefined,
  projectId: string,
  actorId: string,
): FeedbackDefaults {
  const defaults = readFeedbackDefaults(projectId, actorId);
  if (defaults.department || defaults.assigneeId || !clip) return defaults;
  // A saved empty choice explicitly opts out of automatic routing.
  try { if(localStorage.getItem("sceneflow.feedback-defaults."+projectId+"."+actorId)!==null)return defaults; } catch {}
  const assigneeId =
    [...(clip.versions ?? [])].sort((a, b) => b.created - a.created)[0]
      ?.authorId || readShotWorkflow(project, clip).assigneeId;
  return assigneeId ? { assigneeId } : defaults;
}
