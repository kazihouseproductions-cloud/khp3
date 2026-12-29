export type TagShortcuts = Record<string, string>;

// Plain letters belong to playback/editing. Tags use digits or explicit Alt chords.
export function normalizeTagShortcut(value: string): string | null {
  const normalized = value.trim().replace(/\s+/g, "");
  if (!normalized) return "";
  if (/^[0-9]$/.test(normalized)) return normalized;
  const chord = /^(?:alt|option)\+([a-z0-9])$/i.exec(normalized);
  return chord ? "Alt+" + chord[1].toUpperCase() : null;
}

export function shortcutFromKey(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"
  >,
): string | null {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return null;
  // On macOS, Option changes event.key. Physical codes retain the intended chord.
  const key = event.altKey
    ? (/^(?:Key|Digit)([A-Z0-9])$/.exec(event.code)?.[1] ?? event.key)
    : event.key;
  return normalizeTagShortcut((event.altKey ? "Alt+" : "") + key);
}

export function assignedTagShortcut(
  tags: readonly string[],
  shortcuts: TagShortcuts,
  shortcut: string,
): string | undefined {
  return tags.find(
    (tag) => normalizeTagShortcut(shortcuts[tag] ?? "") === shortcut,
  );
}

export function updateTagShortcut(
  shortcuts: TagShortcuts,
  tags: readonly string[],
  label: string,
  value: string,
):
  | { shortcuts: TagShortcuts; error?: undefined }
  | { shortcuts?: undefined; error: string } {
  const shortcut = normalizeTagShortcut(value);
  if (shortcut === null)
    return { error: "Use a number (0–9) or Alt plus a letter or number." };
  const duplicate =
    shortcut &&
    assignedTagShortcut(
      tags.filter((tag) => tag !== label),
      shortcuts,
      shortcut,
    );
  const next = { ...shortcuts, [label]: shortcut };
  // Reassigning an occupied key swaps it with this tag's old key. A previously
  // unassigned tag takes the key and clears its former owner.
  if (duplicate)
    next[duplicate] = normalizeTagShortcut(shortcuts[label] ?? "") ?? "";
  return { shortcuts: next };
}

export function orderedTags(tags: readonly string[], order: readonly string[]) {
  const available = new Set(tags);
  return [...new Set([...order.filter((tag) => available.has(tag)), ...tags])];
}

export function moveTag(
  tags: readonly string[],
  tag: string,
  destination: number,
) {
  const index = tags.indexOf(tag);
  if (index < 0) return [...tags];
  const next = tags.filter((entry) => entry !== tag);
  next.splice(Math.max(0, Math.min(next.length, destination)), 0, tag);
  return next;
}

export type DirectionNote = "up" | "down" | "left" | "right" | "in" | "out";
export function directionNote(
  subject: "camera" | "character",
  direction: DirectionNote,
  amount?: number,
) {
  const distance = Math.max(
    1,
    Math.min(100, Math.round(typeof amount==="number"&&Number.isFinite(amount) ? amount : 10)),
  );
  const verb =
    direction === "in"
      ? subject === "camera"
        ? "zoom in"
        : "move closer"
      : direction === "out"
        ? subject === "camera"
          ? "zoom out"
          : "move farther away"
        : "move " + direction;
  return `${subject === "camera" ? "Camera" : "Character"}: ${verb}${amount===undefined?"":" by "+distance+"%"}.`;
}

export function isTagShortcutTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      !!target.closest(
        "input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,select,[role=textbox],[contenteditable=true],[popover]",
      ))
  );
}

export function tagGesture(moved: boolean): "image" | "text" {
  return moved ? "image" : "text";
}
