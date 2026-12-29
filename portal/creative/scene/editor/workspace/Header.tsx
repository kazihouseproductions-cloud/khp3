import { backendEnabled } from "../../../local";
import {
  Check,
  CircleAlert,
  Download,
  Film,
  Link2,
  History,
  LoaderCircle,
  Pencil,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PlatformSnapshot } from "../../../local";
import { PortalReturn as NotificationBell } from "../../../share";
import type { Project } from "../project/types";
import { DesignIcon } from "../ui/DesignIcon";
import InlineName from "../ui/InlineName";

type Props = {
  project: Project;
  author: string;
  status: string;
  backgroundSaving: boolean;
  backgroundError: string;
  discardFailedFeedback?: () => void;
  selected: number;
  job: string;
  busy: boolean;
  rename: (name: string) => void;
  session: PlatformSnapshot;
  points: () => void;
  render: (selection: boolean) => void;
  exportFeedback: () => void;
  exportHistory?: () => void;
  preload: () => void;
  exit: () => void;
  onProject: (view?: string) => void;
  retry: () => void;
};
export default function Header(p: Props) {
  const [menu, setMenu] = useState<"menu" | null>(null);
  const box = useRef<HTMLElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!menu) return;
    function away(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) setMenu(null);
    }
    function closeOnEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu(null);
    }
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menu]);
  function action(fn: () => void) {
    setMenu(null);
    fn();
  }
  const discardFailedFeedback = p.discardFailedFeedback;
  return (
    <header className="sf-header" ref={box}>
      <div className="sf-header-left">
        <button
          className="sf-header-icon"
          type="button"
          aria-label="Project menu"
          aria-expanded={menu === "menu"}
          onClick={() => setMenu(menu === "menu" ? null : "menu")}
        >
          <DesignIcon name="imgUnion" />
        </button>
        {!backendEnabled && (
          <NotificationBell
            notifications={p.session.notifications}
            onExpand={() => setMenu(null)}
          />
        )}
        <InlineName
          className="sf-project-name"
          value={p.project.title}
          label="Project name"
          maxLength={90}
          inputRef={titleInput}
          readOnly={backendEnabled && p.session.actor.role === "Member"}
          onActivate={() => setMenu(null)}
          onSave={p.rename}
        />
      </div>
      <span className="sf-wordmark">SceneFlow</span>
      <div className="sf-header-right">
        {(p.backgroundError || p.backgroundSaving) && (
          <div
            className="sf-background-save"
            title={p.backgroundError || "Saving changes"}
          >
            {p.backgroundError ? (
              <button
                type="button"
                onClick={p.retry}
                aria-label="Try saving again"
              >
                <CircleAlert aria-hidden="true" /> Try again
              </button>
            ) : (
              <output>
                <LoaderCircle className="sf-save-spinner" aria-hidden="true" />
                <span>Saving…</span>
              </output>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={p.preload}
          disabled={!p.project.clips.length || p.busy}
          title="Preload video"
        >
          <DesignIcon name="imgImage3" />
          <span>Preload Video</span>
        </button>
        <button
          type="button"
          onClick={() => p.onProject("Shots")}
          aria-label="Shot list"
          title="Shots, versions and assignments"
        >
          <Film size={16} /><span>Shots</span>
        </button>
        <button type="button"
          onClick={() => p.onProject()}
          aria-label="Project links"
          title="Project links"
        >
          <Link2 size={16} />
          <span>Project links</span>
        </button>
        <button
          type="button"
          onClick={p.exit}
          aria-label="Close project"
          title="Close project"
        >
          <X size={16} />
          <span>Close project</span>
        </button>
      </div>
      {menu === "menu" && (
        <div className="sf-pop sf-menu">
          <strong>Project menu</strong>
          <button type="button" onClick={() => action(p.points)}>
            <History />
            Checkpoints
          </button>
          <button
            type="button"
            disabled={p.busy || !p.project.clips.length}
            onClick={() => action(() => p.render(false))}
          >
            <Film />
            Export Full Video
          </button>
          <button
            type="button"
            disabled={p.busy || !p.selected}
            onClick={() => action(() => p.render(true))}
          >
            <Download />
            Export Selected Clips
          </button>
          <button
            type="button"
            disabled={p.busy || !p.project.feedback.length}
            onClick={() => action(p.exportFeedback)}
          >
            <Download />
            Export feedback
          </button>
          {p.exportHistory && (
            <button
              type="button"
              onClick={() => action(() => p.exportHistory?.())}
            >
              <Download />
              Export history
            </button>
          )}
          <hr />
          {(!backendEnabled || p.session.actor.role !== "Member") && (
            <button
              type="button"
              onClick={() =>
                action(() => {
                  titleInput.current?.focus();
                  titleInput.current?.select();
                })
              }
            >
              <Pencil />
              Rename project
            </button>
          )}
          <div className="sf-save-indicator">
            {p.author} · {p.session.actor.role}
          </div>
          <div className="sf-save-indicator">
            {p.backgroundError ? (
              <CircleAlert />
            ) : p.backgroundSaving ? (
              <LoaderCircle className="sf-save-spinner" />
            ) : (
              <Check />
            )}
            {p.status}
            {(p.backgroundError || p.status === "Save failed") && (
              <button type="button" onClick={p.retry}>
                Retry
              </button>
            )}
          </div>
          {discardFailedFeedback && (
            <button type="button" onClick={() => action(discardFailedFeedback)}>
              Discard failed feedback
            </button>
          )}
        </div>
      )}
    </header>
  );
}
