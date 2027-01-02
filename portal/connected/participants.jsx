import { useRef, useState } from "react";
import { columnName } from "../studio/source/modules/writer/app/cell39.js";

export function watch(session, kind, id) {
  const focus = (e) => {
    e.stopPropagation();
    session.current?.select({ kind, id });
  };
  return { onFocus: focus, onPointerDown: focus };
}
export function focusCell(session, content, field) {
  const label = field.getAttribute("aria-label") || "";
  const cell = /^([A-Z]+)(\d+)$/.exec(label);
  const heading = /^Column (\d+)$/.exec(label);
  if (heading)
    session.current.select({
      kind: "heading",
      id: content.columns[Number(heading[1]) - 1],
    });
  else if (cell)
    session.current.select({
      kind: "cell",
      id: content.rows[Number(cell[2]) - 1],
      column: content.columns.find((_, i) => columnName(i) === cell[1]),
    });
  else session.current.select(null);
}
function location(content, selected) {
  if (!selected) return "";
  const { id, kind, column } = selected;
  if (kind === "cell" || kind === "heading") {
    const x = content.columns.indexOf(column || id),
      y = content.rows.indexOf(id);
    if (x < 0) return "";
    return kind === "cell" && y >= 0
      ? columnName(x) + (y + 1)
      : "column " + columnName(x);
  }
  const list =
    kind === "panel"
      ? content.shots.flatMap((s) => s.panels)
      : content[kind + "s"];
  const index = list?.findIndex((x) => x.id === id);
  return index >= 0 ? kind + " " + (index + 1) : "";
}
function Proposal({ state, session }) {
  const edit = state.proposal;
  if (!edit || !session) return null;
  const { id, rectangle, operation } = edit;
  const node = state.content.nodes?.find((n) => n.id === id);
  const clip = state.content.clips?.find((c) => c.id === id);
  const panel = state.content.shots
    ?.flatMap((s) => s.panels)
    .find((p) => p.id === id);
  const canRetry =
    (operation === "mood.move" && node) ||
    (operation === "clip.move" && clip && clip.version === edit.version) ||
    (operation === "panel.retime" && panel && panel.frames === edit.previous);
  const proposed = rectangle
    ? "x " +
      rectangle.x +
      ", y " +
      rectangle.y +
      ", " +
      rectangle.width +
      " × " +
      rectangle.height
    : operation === "clip.move"
      ? "frame " + edit.start + ", track " + (edit.track + 1)
      : operation === "panel.retime"
        ? edit.frames + " frames"
        : "review the order or selection";
  return (
    <div className="row wrap">
      <span>Proposed change · {proposed}</span>
      {canRetry && (
        <button
          type="button"
          disabled={!state.canEdit || !state.live || !!state.pending}
          onClick={() => {
            const gesture = session.current.begin(
              { id, kind: node ? "node" : panel ? "panel" : "clip" },
              node ? "geometry" : "timing",
            );
            gesture?.drop(edit);
          }}
        >
          Retry move
        </button>
      )}
      <button type="button" onClick={() => session.current.dismissMove()}>
        Dismiss proposal
      </button>
    </div>
  );
}

export function Participants({ state, session }) {
  return (
    <>
      {state.peers?.length > 0 && (
        <ul aria-label="Also here" className="row wrap">
          {state.peers.map((p, i) => {
            const label = location(state.content, p.moving || p.selection);
            return (
              <li
                key={i}
                style={{
                  listStyle: "none",
                  padding: "3px 9px",
                  borderRadius: 12,
                  border: "1px solid #8887",
                }}
              >
                {p.name}
                {label && " · " + (p.moving ? "moving " : "") + label}
              </li>
            );
          })}
        </ul>
      )}
      {state.moveNotice && <p role="status">{state.moveNotice}</p>}
      <Proposal state={state} session={session} />
    </>
  );
}

// Capture the initial item and its neighbours once. A remote update cannot
// silently change the meaning of the drop while the button is held down.
export function DragValue({
  label,
  session,
  kind,
  id,
  property,
  enabled,
  value,
  min,
  max,
  edit,
}) {
  const pointer = useRef();
  const [hint, show] = useState("");
  const ordering = property === "order";
  function cancel() {
    const p = pointer.current;
    pointer.current = null;
    p?.move?.cancel();
  }
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!enabled}
      title={
        ordering
          ? "Drag horizontally to change the order or use the earlier and later buttons"
          : "Drag horizontally to change timing or enter a frame value"
      }
      style={{ touchAction: "none", cursor: "ew-resize", alignSelf: "start" }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || pointer.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = {
          id: e.pointerId,
          x: e.clientX,
          value,
          min,
          max,
          edit,
        };
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        const dx = e.clientX - p.x;
        if (!p.move) {
          if (Math.abs(dx) < 4) return;
          p.move = session.current.begin({ kind, id }, property);
          if (!p.move) return cancel();
          p.move.cleanup(() => {
            if (pointer.current === p) pointer.current = null;
            show("");
          });
        }
        const next = Math.min(
          p.max,
          Math.max(p.min, p.value + Math.round(dx / (ordering ? 36 : 4))),
        );
        p.proposed = next === p.value ? null : p.edit(next);
        p.move.preview(p.proposed);
        show(
          ordering
            ? "Position " + (next + 1)
            : kind === "clip"
              ? "Frame " + next
              : next + " frames",
        );
      }}
      onPointerUp={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        pointer.current = null;
        if (p.proposed) p.move.drop(p.proposed);
        else p.move?.cancel();
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
    >
      ↔ {hint || label}
    </button>
  );
}

// A gesture mutates only the temporary local transform until the server grants its claim.
export function MoveHandle({ node, session, enabled }) {
  const pointer = useRef();
  function cancel() {
    const current = pointer.current;
    pointer.current = null;
    current?.move?.cancel();
  }
  return (
    <button
      type="button"
      style={{ touchAction: "none", cursor: "grab", alignSelf: "start" }}
      disabled={!enabled}
      aria-label="Drag node"
      title="Drag to move or enter coordinates below"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || pointer.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          origin: node.rectangle,
        };
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        const dx = Math.round(e.clientX - p.x),
          dy = Math.round(e.clientY - p.y);
        const card = e.currentTarget.closest("article");
        if (!p.move) {
          if (Math.hypot(dx, dy) < 4) return;
          p.move = session.current.begin(
            { kind: "node", id: node.id },
            "geometry",
          );
          if (!p.move) {
            cancel();
            return;
          }
          p.move.cleanup(() => {
            card.style.transform = "";
            card.style.zIndex = "";
            if (pointer.current === p) pointer.current = null;
          });
        }
        const clamp = (n) => Math.min(16000, Math.max(0, n));
        const x = clamp(p.origin.x + dx),
          y = clamp(p.origin.y + dy);
        card.style.zIndex = "2";
        card.style.transform =
          "translate(" + (x - p.origin.x) + "px," + (y - p.origin.y) + "px)";
        p.rectangle = { ...p.origin, x, y };
        p.move.preview({
          operation: "mood.move",
          id: node.id,
          rectangle: p.rectangle,
        });
      }}
      onPointerUp={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        pointer.current = null;
        p.move?.drop({
          operation: "mood.move",
          id: node.id,
          rectangle: p.rectangle,
        });
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
    >
      ⠿ Move
    </button>
  );
}
