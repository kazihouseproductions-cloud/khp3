import { Hand } from "lucide-react";

export default function HandToolButton({
  active,
  toggle,
  compact = false,
}: {
  active: boolean;
  toggle: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className={
        compact ? `sft-icon ${active ? "sft-toggled" : ""}` : "rv-command"
      }
      aria-label="Hand tool"
      aria-keyshortcuts="H"
      aria-pressed={active}
      title="Hand tool (H) · Drag to pan the timeline"
      onClick={toggle}
    >
      <Hand size={compact ? 17 : 18} aria-hidden="true" />
      {!compact && (
        <>
          <span>Hand tool</span>
          <small>H</small>
        </>
      )}
    </button>
  );
}
