
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  X,
  FolderOpen,
  Hand,
  Image as ImageIcon,
  Link2,
  ListTodo,
  MessageSquare,
  MessagesSquare,
  CircleCheckBig,
  MousePointer2,
  Redo2,
  PencilRuler,
  RotateCcw,
  StickyNote,
  Table2,
  Type,
  Undo2,
} from "lucide-react";

import { useEffect, useRef, useState } from "react";
import { type ItemKind, itemLabels, type Tool } from "../lib/board-model";


export const itemIcons = {
  sticky: StickyNote,
  text: Type,
  image: ImageIcon,
  link: Link2,
  todo: ListTodo,
  calendar: CalendarDays,
  table: Table2,
  collection: FolderOpen,
  comment: MessageSquare,
};

const creationTools: ItemKind[] = [
  "sticky",
  "text",
  "image",
  "link",
  "todo",
  "calendar",
  "table",
  "collection",
];
const pointerTools = [
  { id: "select", label: "Select", icon: MousePointer2, shortcut: "V" },
  { id: "grab", label: "Grab", icon: Hand, shortcut: "H" },
  { id: "comment", label: "Comment", icon: MessageSquare, shortcut: "C" },
] as const;

export function Sidebar({
  boardTitle,
  onTitleChange,
  readOnlyTitle = false,
  readOnly=false,
  onMessages, onTasks,
  tool,
  onTool,
  onAdd,
  onFiles,
  onProject,
  onBrowse,
}: {
  boardTitle: string;
  onTitleChange: (title: string) => void;
  readOnlyTitle?: boolean;
  readOnly?: boolean;
  onMessages: () => void;
  onTasks: () => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  onAdd: (kind: ItemKind) => void;
  onFiles: () => void;
  onProject: () => void;
  onBrowse: () => void;
}) {
  return (
    <aside className="tool-panel" aria-label="Canvas tools">
      <div className="brand-heading">
        <PencilRuler size={21} aria-hidden="true" />
        <h1 className="font-semibold">Canvas</h1>
      </div>
      <BoardTitle
        key={boardTitle}
        title={boardTitle}
        onChange={onTitleChange}
        readOnly={readOnlyTitle}
      />
      {!readOnly && <nav className="creation-tools" aria-label="Add to board">
        {creationTools.map((kind) => {
          const Icon = itemIcons[kind];
          return (
            <button
              className="tool-button"
              type="button"
              key={kind}
              aria-label={itemLabels[kind]}
              onClick={() => onAdd(kind)}
              title={`Add ${itemLabels[kind]}`}
            >
              <Icon />
              <span>{itemLabels[kind]}</span>
            </button>
          );
        })}
        <button
          className="tool-button"
          type="button"
          aria-label="Connect"
          aria-pressed={tool === "connect"}
          onClick={() => onTool("connect")}
          title="Connect two elements"
        >
          <ArrowUpRight />
          <span>Connect</span>
        </button>
      </nav>}
      <div className="navigation-tools" role="toolbar" aria-label="Canvas navigation">
        {pointerTools.filter(({id})=>!readOnly||id!=="comment").map(({ id, label, icon: Icon, shortcut }) => (
          <button
            className="tool-button"
            type="button"
            key={id}
            aria-label={label}
            aria-pressed={tool === id}
            onClick={() => onTool(id)}
            title={`${label} (${shortcut})`}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
        <button type="button" className="tool-button" onClick={onTasks} title="Canvas tasks" aria-label="Tasks">
          <CircleCheckBig /><span>Tasks</span>
        </button>
        <button type="button" className="tool-button" onClick={onMessages} title="Messages" aria-label="Messages">
          <MessagesSquare /><span>Messages</span>
        </button>
        {!readOnly && <button type="button" className="tool-button" onClick={onBrowse} title="From project" aria-label="From project">
          <FolderOpen /><span>From project</span>
        </button>}
        <button type="button" className="tool-button" onClick={onProject} title="Project links" aria-label="Project links">
          <Link2 /><span>Project links</span>
        </button>
        <button
          type="button"
          className="tool-button exit-button"
          onClick={onFiles}
          title="Close board" aria-label="Close board"
        >
          <X />
          <span>Close board</span>
        </button>
      </div>
    </aside>
  );
}

function BoardTitle({
  title,
  onChange,
  readOnly,
}: {
  title: string;
  onChange: (title: string) => void;
  readOnly: boolean;
}) {
  const [draft, setDraft] = useState(title);
  const cancelled = useRef(false);
  return (
    <label className="board-name-field">
      <span>BOARD</span>
      <input
        aria-label="Board title"
        title={readOnly ? "Board title" : "Edit board title"}
        readOnly={readOnly}
        value={draft}
        maxLength={120}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const value = cancelled.current ? title : draft.trim() || "Untitled board";
          cancelled.current = false;
          setDraft(value);
          onChange(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function BottomToolbar({
  tool,
  onTool,
  canUndo,
  canRedo,
  canRotate,
  onUndo,
  onRedo,
  onRotate,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  canRotate: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRotate: () => void;
}) {
  return (
    <div className="bottom-toolbar" role="toolbar" aria-label="Board actions">
      {pointerTools.map(({ id, label, icon: Icon, shortcut }) => (
        <button
          type="button"
          className="bottom-action"
          key={id}
          aria-label={label}
          aria-pressed={tool === id}
          title={`${label} (${shortcut})`}
          onClick={() => onTool(id)}
        >
          <Icon />
          <span className="toolbar-label">{label}</span>
        </button>
      ))}
      <button
        type="button"
        className="bottom-action"
        aria-label="Undo"
        aria-disabled={!canUndo}
        title="Undo (Ctrl+Z)"
        onClick={onUndo}
      >
        <Undo2 />
        <span className="toolbar-label">Undo</span>
      </button>
      <button
        type="button"
        className="bottom-action"
        aria-label="Redo"
        aria-disabled={!canRedo}
        title="Redo (Ctrl+Shift+Z)"
        onClick={onRedo}
      >
        <Redo2 />
        <span className="toolbar-label">Redo</span>
      </button>
      <button
        type="button"
        className="bottom-action"
        aria-label="Rotate"
        aria-disabled={!canRotate}
        aria-pressed={tool === "rotate"}
        title="Rotate: drag selected objects"
        onClick={onRotate}
      >
        <RotateCcw />
        <span className="toolbar-label">Rotate</span>
      </button>
    </div>
  );
}

