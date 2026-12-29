import type { Project } from "../project/types";

export type FeedbackDepartmentDefinition = {
  name: string;
  code: string;
  color: string;
  shortcut: string;
};

const defaults: FeedbackDepartmentDefinition[] = [
  { name: "Animation", code: "ANM", color: "#387d9f", shortcut: "T" },
  { name: "Art", code: "ART", color: "#9164ad", shortcut: "A" },
  { name: "Editing", code: "EDT", color: "#b87536", shortcut: "E" },
  { name: "Producer", code: "PRD", color: "#487b65", shortcut: "P" },
  { name: "Camera", code: "CAM", color: "#4178a2", shortcut: "" },
  { name: "Lighting", code: "LGT", color: "#9c7431", shortcut: "" },
  { name: "Compositing", code: "CMP", color: "#7f689e", shortcut: "" },
];

export function normalizeDepartmentShortcut(value: unknown) {
  if (typeof value !== "string") return "";
  const key = value.trim().toUpperCase();
  // Transport, voice and navigation retain their keys in Review mode.
  return /^[A-Z]$/.test(key) && !["J", "K", "L", "V"].includes(key) ? key : "";
}

export function feedbackDepartmentDefinitions(
  project?: Pick<Project, "workspaceSettings">,
): FeedbackDepartmentDefinition[] {
  const saved = project?.workspaceSettings?.feedbackDepartments;
  const configured = Array.isArray(saved) ? saved : [];
  const byName = new Map(
    defaults.map((entry) => [entry.name.toLocaleLowerCase(), { ...entry }]),
  );
  for (const raw of configured) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const name =
      typeof raw.name === "string" ? raw.name.trim().slice(0, 36) : "";
    if (!name) continue;
    const previous = byName.get(name.toLocaleLowerCase());
    byName.set(name.toLocaleLowerCase(), {
      name,
      code:
        typeof raw.code === "string" && /^[A-Z0-9]{1,4}$/i.test(raw.code.trim())
          ? raw.code.trim().toUpperCase()
          : (previous?.code ?? name.slice(0, 3).toUpperCase()),
      color:
        typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color)
          ? raw.color
          : (previous?.color ?? "#537c87"),
      shortcut:
        raw.shortcut === undefined
          ? (previous?.shortcut ?? "")
          : normalizeDepartmentShortcut(raw.shortcut),
    });
  }
  const used = new Set<string>();
  return [...byName.values()].map((entry) => {
    const shortcut =
      entry.shortcut && !used.has(entry.shortcut) ? entry.shortcut : "";
    if (shortcut) used.add(shortcut);
    return { ...entry, shortcut };
  });
}

export function feedbackDepartmentStyle(
  name?: string,
  project?: Pick<Project, "workspaceSettings">,
): FeedbackDepartmentDefinition {
  const key = name?.trim().toLocaleLowerCase();
  const legacy: Record<string, string> = {
    anm: "animation",
    ani: "animation",
    art: "art",
    edt: "editing",
    edi: "editing",
    prd: "producer",
    cam: "camera",
    lgt: "lighting",
    cmp: "compositing",
  };
  return (
    feedbackDepartmentDefinitions(project).find(
      (entry) =>
        entry.name.toLocaleLowerCase() === key ||
        entry.code.toLocaleLowerCase() === key ||
        entry.name.toLocaleLowerCase() === (key ? legacy[key] : undefined),
    ) ?? {
      name: name || "",
      code: name ? name.slice(0, 3).toUpperCase() : "",
      color: "#537c87",
      shortcut: "",
    }
  );
}

export function feedbackDepartmentForKey(
  project: Pick<Project, "workspaceSettings">,
  key: string,
) {
  const shortcut = normalizeDepartmentShortcut(key);
  return shortcut
    ? feedbackDepartmentDefinitions(project).find(
        (entry) => entry.shortcut === shortcut,
      )?.name
    : undefined;
}

export function setFeedbackDepartmentDefinition(
  project: Project,
  definition: FeedbackDepartmentDefinition,
) {
  const name = definition.name.trim().slice(0, 36);
  if (!name) throw new Error("A department needs a name.");
  const shortcut = normalizeDepartmentShortcut(definition.shortcut);
  if (definition.shortcut.trim() && !shortcut)
    throw new Error(
      "Use one letter. J, K, L and V stay with playback and voice.",
    );
  if (!/^#[0-9a-f]{6}$/i.test(definition.color))
    throw new Error("Choose a valid department color.");
  const code = definition.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,4}$/.test(code))
    throw new Error(
      "Use one to four letters or numbers for the department code.",
    );
  const definitions = feedbackDepartmentDefinitions(project).map((entry) => ({
    ...entry,
    shortcut: shortcut && entry.shortcut === shortcut ? "" : entry.shortcut,
  }));
  const index = definitions.findIndex(
    (entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );
  const next = { name, code, color: definition.color, shortcut };
  if (index >= 0) definitions[index] = next;
  else definitions.push(next);
  project.workspaceSettings ??= {};
  project.workspaceSettings.feedbackDepartments = definitions;
}

export function departmentTextColor(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return "#fff";
  const channels = [1, 3, 5]
    .map((offset) => parseInt(color.slice(offset, offset + 2), 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.18 ? "#172b34" : "#fff";
}
