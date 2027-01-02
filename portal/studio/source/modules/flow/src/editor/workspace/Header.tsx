import { backendEnabled } from "@khp/platform/server-api";
import {
  Check,
  CircleAlert,
  Download,
  Film,
  History,
  LoaderCircle,
  Pencil,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { PlatformSnapshot } from "../../lib/platform";
import type { Project } from "../project/types";
import { DesignIcon } from "../ui/DesignIcon";
import InlineName from "../ui/InlineName";

type Props = {
  controls?: ReactNode;
  readOnly?: boolean;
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
  exportRange?:()=>void;
  exportFeedback: () => void;
  exportHistory?: () => void;
  preload: () => void;
  exit: () => void;
  beforeOpen: () => Promise<void>;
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
        <InlineName
          className="sf-project-name"
          value={p.project.title}
          label="Project name"
          maxLength={90}
          inputRef={titleInput}
          readOnly={
            p.readOnly || (backendEnabled && p.session.actor.role === "Member")
          }
          onActivate={() => setMenu(null)}
          onSave={p.rename}
        />
      </div>
      {p.controls ?? <span className="sf-wordmark">SceneFlow</span>}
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
        <label className="sf36export"><Download size={15}/><select value="" onChange={e=>{
          if(e.target.value==='feedback')p.exportFeedback()
          else if(e.target.value==='range')p.exportRange?.()
          else p.render(e.target.value==='selected')
        }} disabled={p.busy || (process.env.KHP_AUTH && !parent.qStudio.canExport)} aria-label="Export video">
          <option disabled value="">Export</option>
          <option value="full" disabled={!p.project.clips.length}>Full timeline</option>
          <option value="range" disabled={!p.exportRange}>Selected range</option>
          <option value="selected" disabled={!p.selected}>Selected clips</option>
          <option value="feedback" disabled={!p.project.feedback.length || (process.env.KHP_AUTH && !parent.qStudio.canExportFeedback)}>Feedback</option>
        </select></label>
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
          onClick={p.exit}
          aria-label="Exit to Files"
          title="Exit to Files"
        >
          <DesignIcon name="imgUnion1" />
          <span>Exit to Files</span>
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
          {!p.readOnly &&
            (!backendEnabled || p.session.actor.role !== "Member") && (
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
