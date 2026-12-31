import { ChevronLeft, ChevronRight, GripVertical, Link2, Plus, ScanLine } from "lucide-react";
import Image from "../../image";
import { TaskMark } from "../../../task-mark";
import { type CSSProperties, type PointerEvent, useLayoutEffect, useRef } from "react";
import type { TodoEntry } from "../lib/board-model";
import {
  type BoardItem,
  itemRect,
  safeLink,
  type Tool,
  tableCells,
  tableLimits,
} from "../lib/board-model";
import { CommentThread } from "./comment-thread";
import { TodoCard } from "./todo-card";

export function BoardCard({
  item,
  taskStatus,
  selected,
  tool,
  onFocus,
  onUpdate,
  onPointerDown,
  onInvalidLink,
  onOpenProject,
  areaCount,
  onBreakdown,
  commentAuthor,
  focusComment,
  onPostProject,
  onPostComment,
  onExpandTable,
  onResize,
  onResizeStart,
  onTextHeight,
  onAddTodo,
  onUpdateTodo,
  onDeleteTodo,
  layer,
  connectTarget,
}: {
  item: BoardItem;
  taskStatus?: string;
  selected: boolean;
  tool: Tool;
  onFocus: () => void;
  onUpdate: (changes: Partial<BoardItem>) => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onInvalidLink: () => void;
  onOpenProject: () => void;
  areaCount?: number;
  onBreakdown: () => void;
  commentAuthor: string;
  focusComment: boolean;
  onPostProject: (text:string, request:string) => Promise<void>;
  onPostComment: (text: string) => void;
  onExpandTable: (axis: "row" | "column") => void;
  onResize: (dx: number, dy: number) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>) => void;
  onTextHeight: (id: string, height: number | null) => void;
  onAddTodo: () => void;
  onDeleteTodo?: (id: string) => void;
  onUpdateTodo: (id: string, changes: Partial<Pick<TodoEntry, "text" | "done">>) => void;
  layer: number;
  connectTarget: boolean;
}) {
  const linkInput = useRef<HTMLInputElement>(null);
  const textMirror = useRef<HTMLDivElement>(null);
  const { id, kind } = item;
  useLayoutEffect(() => {
    const mirror = textMirror.current;
    if (kind !== "text" || !mirror) return;
    const report = () => onTextHeight(id, mirror.offsetHeight + 2);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(mirror, { box: "border-box" });
    return () => {
      observer.disconnect();
      onTextHeight(id, null);
    };
  }, [id, kind, onTextHeight]);
  const interactiveTool =
    tool === "connect" || tool === "grab" || tool === "comment" || tool === "rotate";
  const locked = item.locked || interactiveTool;
  const { height } = itemRect(item);
  const styles = {
    left: item.x,
    top: item.y,
    width: item.width,
    minHeight: kind === "text" ? item.height : height,
    height: ["todo", "image", "table", "comment"].includes(item.kind) ? height : undefined,
    zIndex: layer,
    transform: `rotate(${item.rotation}deg)`,
    ...(item.kind === "sticky" ? { "--sticky-note-color": item.color } : {}),
  } as CSSProperties;

  function start(event: PointerEvent<HTMLElement>) {
    if (tool === "grab" || tool === "comment" || event.button === 1) return;
    event.stopPropagation();
    onPointerDown(event);
  }

  return (
    <section
      className={`board-card card-${item.kind} ${selected ? "is-selected" : ""} ${item.locked ? "is-locked" : ""} ${interactiveTool ? "pointer-tool-active" : ""} ${connectTarget ? "is-connect-target" : ""}`}
      style={styles}
      aria-label={`${item.title} card`}
      data-card-id={item.id}
      onPointerDown={start}
      onFocus={onFocus}
    >
      {item.kind === "sticky" && (
        <>
          <div className="sticky-grip" aria-hidden="true">
            <GripVertical size={13} />
          </div>
          <textarea
            aria-label="Sticky note content"
            placeholder="Write something…"
            value={item.text}
            readOnly={locked}
            onChange={(e) => onUpdate({ text: e.target.value })}
            spellCheck={false}
          />
        </>
      )}
      {item.kind === "text" && (
        <>
          <div className="text-grip" aria-hidden="true">
            <GripVertical size={13} />
          </div>
          <div className="text-field">
            <div ref={textMirror} className="text-measure" aria-hidden="true">
              {item.text || "Start writing..."}
              {"\u200b"}
            </div>
            <textarea
              className="text-content"
              aria-label="Text content"
              placeholder="Start writing..."
              value={item.text}
              readOnly={locked}
              onChange={(e) => onUpdate({ text: e.target.value })}
            />
          </div>
        </>
      )}
      {item.kind === "link" && item.projectRef && (
        <>
          <div className="link-heading">
            {taskStatus ? <><TaskMark label={taskStatus} small decorative/>Task · {taskStatus}</> :
              <><Link2 size={15}/>{item.projectRef.kind==="Cutroom"?"Cutroom scene":item.projectRef.kind==="SceneFlow"?"SceneFlow shot":"Project task"}</>}
          </div>
          <button type="button" className="open-project-card" onClick={onOpenProject} disabled={interactiveTool} title={item.title}>
            <span>{item.title}</span><ChevronRight size={15}/>
          </button>
        </>
      )}
      {item.kind === "link" && !item.projectRef && (
        <>
          <div className="link-heading">
            <Link2 size={16} />
            <span>Reference Link</span>
          </div>
          <div className="link-body">
            <input
              ref={linkInput}
              type="text"
              aria-label="Reference link URL"
              placeholder="https://"
              value={item.url}
              readOnly={locked}
              onChange={(e) => onUpdate({ url: e.target.value })}
              spellCheck={false}
            />
            <button
              type="button"
              className="open-link"
              disabled={locked}
              onClick={() => {
                const url = safeLink(item.url);
                if (url) window.open(url, "_blank", "noopener,noreferrer");
                else {
                  onInvalidLink();
                  linkInput.current?.focus();
                }
              }}
            >
              Open Link
            </button>
          </div>
        </>
      )}
      {item.kind === "todo" && (
        <TodoCard
          item={item}
          disabled={locked}
          onAdd={onAddTodo}
          onUpdate={onUpdateTodo}
          onDelete={onDeleteTodo}
        />
      )}
      {item.kind === "image" && item.image && (
        <Image
          className="board-image"
          src={item.image.src}
          alt={item.image.name}
          width={Math.max(1, Math.round(item.width))}
          height={Math.max(1, Math.round(item.height))}
          unoptimized
          draggable={false}
        />
      )}
      {kind === "image" && !!areaCount && !interactiveTool && (
        <button
          type="button"
          className="boardAreas"
          title="Open picture breakdown"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onBreakdown}
        >
          <ScanLine size={14} /> {areaCount} {areaCount === 1 ? "area" : "areas"}
        </button>
      )}
      {(kind === "image" || kind === "text") && selected && !locked && (
        <button
          type="button"
          className="card-resize-handle"
          aria-label={`Resize ${kind}`}
          title="Drag to resize · Arrow keys to adjust"
          onPointerDown={onResizeStart}
          onKeyDown={(event) => {
            const direction = {
              ArrowUp: [0, -1],
              ArrowRight: [1, 0],
              ArrowDown: [0, 1],
              ArrowLeft: [-1, 0],
            }[event.key];
            if (!direction) return;
            event.preventDefault();
            const step = event.shiftKey ? 50 : 10;
            onResize(direction[0] * step, direction[1] * step);
          }}
        />
      )}
      {item.kind === "calendar" && (
        <CalendarPreview item={item} disabled={locked} onUpdate={onUpdate} />
      )}
      {item.kind === "table" && (
        <TablePreview item={item} disabled={locked} onUpdate={onUpdate} onExpand={onExpandTable} />
      )}
      {item.kind === "comment" && (
        <CommentThread
          messages={item.messages}
          author={commentAuthor}
          focusComposer={focusComment}
          onPostProject={onPostProject}
          disabled={locked}
          onPost={onPostComment}
        />
      )}
    </section>
  );
}

function CalendarPreview({
  item,
  disabled,
  onUpdate,
}: {
  item: BoardItem;
  disabled: boolean;
  onUpdate: (changes: Partial<BoardItem>) => void;
}) {
  const date = new Date(`${item.date}T12:00:00`);
  const year = date.getFullYear();
  const month = date.getMonth();
  const start = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  function moveMonth(direction: number) {
    const next = new Date(year, month + direction, 1, 12);
    onUpdate({ date: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01` });
  }
  return (
    <>
      <div className="calendar-heading">
        <button
          className="icon-button"
          type="button"
          disabled={disabled}
          aria-label="Previous month"
          onClick={() => moveMonth(-1)}
        >
          <ChevronLeft />
        </button>
        <h3>{date.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h3>
        <button
          className="icon-button"
          type="button"
          disabled={disabled}
          aria-label="Next month"
          onClick={() => moveMonth(1)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="calendar-grid">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
          <span className="weekday" key={day}>
            {day}
          </span>
        ))}
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].slice(0, start).map((day) => (
          <span key={`empty-${day}`} />
        ))}
        {Array.from({ length }, (_, index) => index + 1).map((day) => (
          <button
            type="button"
            key={day}
            disabled={disabled}
            aria-label={`Select ${day} ${date.toLocaleDateString("en-US", { month: "long", year: "numeric" })}`}
            aria-pressed={day === date.getDate()}
            onClick={() =>
              onUpdate({
                date: `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
              })
            }
          >
            {day}
          </button>
        ))}
      </div>
    </>
  );
}

function TablePreview({
  item,
  disabled,
  onUpdate,
  onExpand,
}: {
  item: BoardItem;
  disabled: boolean;
  onUpdate: (changes: Partial<BoardItem>) => void;
  onExpand: (axis: "row" | "column") => void;
}) {
  const cells = tableCells(item.text);
  const columns = cells[0].length;
  const scroll = useRef<HTMLDivElement>(null);
  const textLength = JSON.stringify(cells).length;

  function expand(axis: "row" | "column") {
    onExpand(axis);
    requestAnimationFrame(() => {
      if (!scroll.current) return;
      if (axis === "row") scroll.current.scrollTop = scroll.current.scrollHeight;
      else scroll.current.scrollLeft = scroll.current.scrollWidth;
    });
  }
  return (
    <>
      <div className="table-heading">
        <h3>Table</h3>
        <button
          type="button"
          aria-label="Add row"
          disabled={
            disabled ||
            cells.length >= tableLimits.rows ||
            textLength + columns * 3 + 2 > tableLimits.text
          }
          onClick={() => expand("row")}
        >
          <Plus size={12} /> Row
        </button>
        <button
          type="button"
          aria-label="Add column"
          disabled={
            disabled ||
            columns >= tableLimits.columns ||
            textLength + cells.length * 3 > tableLimits.text
          }
          onClick={() => expand("column")}
        >
          <Plus size={12} /> Column
        </button>
      </div>
      <div className="table-scroll" data-canvas-scroll data-card-interactive ref={scroll}>
        <table className="preview-table" style={{ minWidth: columns * 72 }}>
          <tbody>
            {cells.map((row, rowIndex) => (
              // Rows and columns are append-only, so cell positions are stable keys.
              // biome-ignore lint/suspicious/noArrayIndexKey: Rows cannot move.
              <tr key={rowIndex}>
                {row.map((cell, columnIndex) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: Columns cannot move.
                  <td key={columnIndex}>
                    <input
                      aria-label={`Table row ${rowIndex + 1} column ${columnIndex + 1}`}
                      value={cell}
                      readOnly={disabled}
                      placeholder="—"
                      onChange={(event) => {
                        const next = cells.map((current) => [...current]);
                        next[rowIndex][columnIndex] = event.target.value;
                        const text = JSON.stringify(next);
                        if (text.length <= tableLimits.text && !event.target.value.includes("\0"))
                          onUpdate({ text });
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
