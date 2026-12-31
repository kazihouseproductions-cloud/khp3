"use client";

import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
  RotateCcw,
  ScanLine,
  Trash2,
} from "lucide-react";
import Image from "../../image";
import {projectMedia} from "../../local";
import {useEffect,useState,useRef,type CSSProperties} from "react";
import {isItemLocked,layerZIndex,noteColors,type BoardAction,type BoardHistory} from "../lib/board-model";
import {BoardCard} from "./board-card";
import {BoardConnections} from "./board-connections";
import {BottomToolbar,Sidebar} from "./board-controls";
import {CollectionCard} from "./collection-card";
import {LayersPanel} from "./layers-panel";
import {useBoardCanvas} from "./use-board-canvas";
import {useImagePlacement} from "./use-image-placement";
import { ShareBoardDialog } from "../../share"
type BoardUser={id:string;name:string;role:string};
function canCreateBoard(actor?:BoardUser){return actor?.role === "Admin" || actor?.role === "Executive"}
export function BoardWorkspace({
  document,
  marked, tasks,
  onAction, readOnly=false, onMessages,
  onRename,
  onExit,
  onProject,
  onPostProject,
  actor,
  sourceCard,
  sourceRow,
  connected,
  persistent,
  onRetainImage,
  uploadImage,
  people,
}: {
  document: {title:string;history:BoardHistory};
  marked: Record<string, number>;
  tasks: Record<string,{status:string}>;
  readOnly?: boolean;
  onMessages:()=>void;
  onAction: (action: BoardAction) => void;
  onRename: (title: string) => void;
  onExit: () => void;
  onProject: (image?:string,view?:string,target?:string) => void;
  onPostProject: (card:string, text:string, request:string) => Promise<void>;
  actor?: BoardUser;
  sourceCard: string | null;
  sourceRow: string | null;
  connected: boolean;
  persistent: boolean;
  onRetainImage: (url: string) => void;
  uploadImage?: (
    file: File,
    signal: AbortSignal,
  ) => Promise<{ src: string; assetVersionId: string }>;
  people?: BoardUser[];
}) {
  const canvas = useBoardCanvas(document.history, onAction, canCreateBoard(actor), Boolean(people));
  const [layersOpen, setLayersOpen] = useState(false);
  const [sharingOpen, setSharingOpen] = useState(false);
  const imagePlacement = useImagePlacement({
    onPlace: canvas.placeImage,
    onRetain: onRetainImage,
    onSelect: () => canvas.changeTool("select"),
    announce: canvas.announce,
    persist: persistent,
    upload: uploadImage,
  });
  const { board, dispatch, tool, selectedIds, view, activeItems, selectionBounds } = canvas;
  const liveCanvas=useRef(canvas);
  liveCanvas.current=canvas;
  useEffect(()=>{
    async function place(event:MessageEvent) {
      if(readOnly)return;
      if(event.origin!==location.origin || event.source!==window.parent ||
         event.data?.type!=="khp:insert" || event.data.board!==new URLSearchParams(location.search).get("board")) return;
      try {
        if(event.data.target){
          liveCanvas.current.placeReference(event.data.target,event.data.title);
          liveCanvas.current.announce("Added a project link.");
          return;
        }
        const {name,key,url}=await projectMedia(event.data.file,event.data.version);
        const image=new window.Image();
        image.src=url;
        await image.decode();
        const {naturalWidth:width,naturalHeight:height}=image;
        liveCanvas.current.placeImage({name,width,height,src:url,assetVersionId:key});
        liveCanvas.current.announce("Added "+name+" from the project.");
      } catch { liveCanvas.current.announce("Could not load this project image."); }
    }
    window.addEventListener("message",place);
    return ()=>window.removeEventListener("message",place);
  },[readOnly]);
  const locatedSource = useRef("");
  useEffect(() => {
    const key = JSON.stringify([sourceCard, sourceRow]);
    if (!sourceCard || locatedSource.current === key) return;
    locatedSource.current = key;
    if (!board.items.some((item) => item.id === sourceCard)) {
      canvas.announce("The source card is no longer on this board.");
      return;
    }
    canvas.selectFromPanel(sourceCard, { ctrl: false, shift: false }, [sourceCard]);
    if (sourceRow)
      requestAnimationFrame(() => {
        const input = canvas.canvasRef.current?.querySelector<HTMLInputElement>(
          `[data-card-id="${CSS.escape(sourceCard)}"] [data-row-id="${CSS.escape(sourceRow)}"]`,
        );
        if (!input) {
          canvas.announce("The source to-do is hidden or no longer on this card.");
          return;
        }
        input.focus({ preventScroll: true });
        const list = input.closest<HTMLElement>(".todo-list");
        if (list) {
          const row = input.getBoundingClientRect();
          const bounds = list.getBoundingClientRect();
          const delta =
            row.top < bounds.top ? row.top - bounds.top : Math.max(0, row.bottom - bounds.bottom);
          list.scrollTop += delta / canvas.view.zoom;
        }
      });
  }, [board.items, canvas, sourceCard, sourceRow]);
  const selected = activeItems.length === 1 ? activeItems[0] : undefined;
  const editableSelection = activeItems.filter((item) => !isItemLocked(item, board.items));
  const allLocked = activeItems.every((item) => item.locked);
  const allHidden = activeItems.every((item) => item.hidden);
  const showNoteColors = selected?.kind === "sticky" && editableSelection.length > 0;
  const rotationAngle = selected
    ? selected.rotation
    : canvas.gesture?.type === "rotate"
      ? canvas.gesture.delta
      : 0;
  return (
    <main className={"moodboard-shell canvasEditor"+(readOnly?" canvasViewer":"")}>
      <div
        ref={canvas.canvasRef}
        className={`board-canvas tool-${tool} ${canvas.gesture?.type === "pan" ? "is-panning" : ""}`}
        role="application"
        aria-label="Canvas workspace"
        tabIndex={-1}
        onPointerDown={canvas.canvasDown}
        onPointerDownCapture={imagePlacement.onPointerDownCapture}
        onPointerMove={canvas.pointerMove}
        onPointerUp={canvas.pointerUp}
        onPointerCancel={canvas.cancelGesture}
        style={
          {
            "--pan-x": `${view.x}px`,
            "--pan-y": `${view.y}px`,
            "--zoom": view.zoom,
          } as CSSProperties
        }
      >
        <div className="board-scene">
          {canvas.visibleItems
            .filter((item) => item.kind === "collection")
            .map((item) => (
              <CollectionCard
                key={item.id}
                item={{ ...item, locked: readOnly || isItemLocked(item, board.items) }}
                members={canvas.renderedItems.filter((child) => child.parentId === item.id)}
                selected={selectedIds.includes(item.id)}
                dropTarget={canvas.dropTarget === item.id}
                tool={tool}
                onPointerDown={(event) => canvas.startCard(event, item.id)}
                onUpdate={(changes) => dispatch({ type: "update", id: item.id, changes })}
                onUnwrap={() => canvas.unwrapCollection(item.id)}
                layer={layerZIndex(item, board.items)}
                connectTarget={canvas.wire?.targetId === item.id}
              />
            ))}
          <BoardConnections
            items={canvas.renderedItems}
            connections={board.connections}
            selected={canvas.selectedEdges}
            wire={canvas.wire}
            zoom={view.zoom}
            onSelect={canvas.edgeDown}
            onKeyboardSelect={canvas.selectEdge}
            onReconnect={canvas.reconnectDown}
          />
          {canvas.visibleItems
            .filter((item) => item.kind !== "collection")
            .map((item) => (
              <BoardCard
                key={item.id}
                taskStatus={tasks[item.id]?.status}
                item={{
                  ...item,
                  messages: item.messages,
                  locked: readOnly || isItemLocked(item, board.items),
                }}
                selected={selectedIds.includes(item.id)}
                tool={tool}
                onFocus={() => canvas.focusCard(item.id)}
                onPointerDown={(event) => canvas.startCard(event, item.id)}
                onUpdate={(changes) => dispatch({ type: "update", id: item.id, changes })}
                onInvalidLink={() => canvas.announce("Enter a valid http:// or https:// link.")}
                onOpenProject={()=>onProject(undefined,"Open",item.id)}
                areaCount={marked[item.image?.assetVersionId || ""]}
                onBreakdown={() => onProject(item.id, "Breakdown")}
                commentAuthor={actor?.name ?? ""}
                focusComment={canvas.newCommentId === item.id}
                onPostProject={(text, request) => onPostProject(item.id, text, request)}
                onPostComment={(text) =>
                  dispatch({
                    type: "reply",
                    id: item.id,
                    message: {
                      id: crypto.randomUUID(),
                      author: actor?.name ?? "",
                      authorId: actor?.id,
                      text,
                      createdAt: Date.now(),
                    },
                  })
                }
                onExpandTable={(axis) => dispatch({ type: "table-expand", id: item.id, axis })}
                onResize={(dx, dy) => canvas.resizeBy(item, dx, dy)}
                onResizeStart={(event) => canvas.startResize(event, item)}
                onTextHeight={canvas.setTextHeight}
                onAddTodo={() =>
                  dispatch({ type: "todo-add", id: item.id, todoId: crypto.randomUUID() })
                }
                onDeleteTodo={
                  canCreateBoard(actor)
                    ? (todoId) =>
                        dispatch({
                          type: "todo-remove",
                          id: item.id,
                          todoId,
                          replacementId: crypto.randomUUID(),
                        })
                    : undefined
                }
                onUpdateTodo={(todoId, changes) =>
                  dispatch({ type: "todo-update", id: item.id, todoId, changes })
                }
                layer={layerZIndex(item, board.items)}
                connectTarget={canvas.wire?.targetId === item.id}
              />
            ))}
          {canvas.marquee && (
            <div
              className="selection-marquee"
              style={{
                left: canvas.marquee.x,
                top: canvas.marquee.y,
                width: canvas.marquee.width,
                height: canvas.marquee.height,
              }}
            />
          )}
          {activeItems.length > 1 && selectionBounds && (
            <div
              className="multi-selection-bounds"
              style={{
                left: selectionBounds.x - 5,
                top: selectionBounds.y - 5,
                width: selectionBounds.width + 10,
                height: selectionBounds.height + 10,
              }}
            />
          )}
          {tool === "rotate" && selectionBounds && editableSelection.length > 0 && (
            <>
              <div
                className="rotation-stem"
                style={{
                  left: selectionBounds.x + selectionBounds.width / 2,
                  top: selectionBounds.y - 32 / view.zoom,
                  height: 32 / view.zoom,
                }}
              />
              <button
                type="button"
                className="rotation-handle"
                aria-label="Drag to rotate selected objects"
                title="Drag to rotate · Shift to snap"
                style={{
                  left: selectionBounds.x + selectionBounds.width / 2,
                  top: selectionBounds.y - 32 / view.zoom,
                  transform: `translate(-50%, -50%) scale(${1 / view.zoom})`,
                }}
                onPointerDown={(event) => canvas.startRotation(event)}
                onKeyDown={(event) => {
                  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                  if (!direction) return;
                  event.preventDefault();
                  canvas.rotateBy(direction * (event.shiftKey ? 15 : 1));
                }}
              >
                <RotateCcw size={16} />
              </button>
              <span
                className="rotation-angle"
                style={{
                  left: selectionBounds.x + selectionBounds.width / 2 + 24 / view.zoom,
                  top: selectionBounds.y - 40 / view.zoom,
                  transform: `scale(${1 / view.zoom})`,
                }}
              >
                {Math.round(rotationAngle)}°
              </span>
            </>
          )}
        </div>
        {!readOnly && activeItems.length > 0 && selectionBounds && tool === "select" && !canvas.gesture && (
          <div
            className="selection-actions"
            role="toolbar"
            aria-label="Selected elements"
            style={
              {
                "--selection-x": `${view.x + selectionBounds.x * view.zoom}px`,
                "--selection-width": showNoteColors
                  ? "340px"
                  : selectedIds.length > 1
                    ? "315px"
                    : selected?.kind==="image" ? "330px" : "224px",
                top: Math.max(6, view.y + selectionBounds.y * view.zoom - 46),
              } as CSSProperties
            }
          >
            {selected?.kind==="image" && selected.image?.assetVersionId && selectedIds.length===1 && (
              <button type="button" className="icon-button pictureTool" aria-label="Picture breakdown" title="Picture breakdown" onClick={()=>onProject(selected.id,"Breakdown")}>
                <ScanLine size={16}/><span>Breakdown</span>
              </button>
            )}
            {selectedIds.length > 1 && (
              <span className="selected-label">{selectedIds.length} selected</span>
            )}
            {showNoteColors && (
              <div className="note-colors">
                {noteColors.map((color, index) => (
                  <button
                    type="button"
                    key={color}
                    style={{ backgroundColor: color }}
                    aria-label={`Note color ${["yellow", "pink", "green", "blue", "purple"][index]}`}
                    aria-pressed={selected.color === color}
                    onClick={() =>
                      dispatch({ type: "update", id: selected.id, changes: { color } })
                    }
                  />
                ))}
              </div>
            )}
            <button
              className="icon-button"
              type="button"
              aria-label="Bring forward"
              title="Bring forward"
              disabled={!editableSelection.length}
              onClick={() =>
                dispatch({ type: "step-layer", ids: selectedIds, direction: "forward" })
              }
            >
              <ArrowUp size={14} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Send backward"
              title="Send backward"
              disabled={!editableSelection.length}
              onClick={() =>
                dispatch({ type: "step-layer", ids: selectedIds, direction: "backward" })
              }
            >
              <ArrowDown size={14} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label={allLocked ? "Unlock" : "Lock"}
              title={allLocked ? "Unlock" : "Lock"}
              onClick={() =>
                dispatch({
                  type: "set-layer-flag",
                  ids: selectedIds,
                  flag: "locked",
                  value: !allLocked,
                })
              }
            >
              {allLocked ? <LockKeyholeOpen size={14} /> : <LockKeyhole size={14} />}
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label={allHidden ? "Show" : "Hide"}
              title={allHidden ? "Show" : "Hide"}
              onClick={() => {
                dispatch({
                  type: "set-layer-flag",
                  ids: selectedIds,
                  flag: "hidden",
                  value: !allHidden,
                });
                if (!allHidden) setLayersOpen(true);
              }}
            >
              {allHidden ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Rotate"
              title="Rotate"
              disabled={!editableSelection.length}
              onClick={canvas.rotateSelection}
            >
              <RotateCcw size={14} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Duplicate selected elements"
              title="Duplicate"
              onClick={canvas.duplicateSelection}
            >
              <Copy size={14} />
            </button>
            <button
              className="icon-button delete-element"
              type="button"
              aria-label="Delete selected elements"
              title={
                persistent && selected?.kind === "comment" && selected.messages.length
                  ? "Remove this card. Shared posts stay in project Messages."
                  : "Delete"
              }
              disabled={!canvas.canDeleteSelection || !editableSelection.length}
              onClick={canvas.deleteSelection}
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>
      <Sidebar
        boardTitle={document.title}
        readOnly={readOnly} onMessages={onMessages}
        onTasks={()=>onProject(selected?.kind==="image"?selected.id:undefined,"Tasks")}
        readOnlyTitle={readOnly || Boolean(people && actor?.role === "Member")}
        onTitleChange={onRename}
        tool={tool}
        onTool={(next) => {
          imagePlacement.cancel();
          canvas.changeTool(next);
        }}
        onAdd={(kind) => {
          if (kind === "image") imagePlacement.choose();
          else {
            imagePlacement.cancel();
            canvas.addItem(kind);
          }
        }}
        onProject={() => onProject(selected?.kind === "image" ? selected.id : undefined, "Links",selected?.projectRef?selected.id:undefined)}
        onBrowse={() => onProject(selected?.kind === "image" ? selected.id : undefined, "From project")}
        onFiles={() => {
          imagePlacement.cancel();
          onExit();
        }}
      />
      <button
        className="elements-toggle"
        type="button"
        aria-label="Toggle layers panel"
        aria-expanded={layersOpen}
        onClick={() => setLayersOpen(!layersOpen)}
      >
        <Layers size={19} />
      </button>
      <LayersPanel
        actor={actor}
        items={board.items}
        selectedIds={selectedIds}
        onSelect={canvas.selectFromPanel}
        onUpdate={(id, changes) => dispatch({ type: "update", id, changes })}
        onReorder={(ids, targetId, position) =>
          dispatch({ type: "reorder", ids, targetId, position })
        }
        onShare={() => {
          imagePlacement.cancel();
          setSharingOpen(true);
        }}
        open={layersOpen}
        onClose={() => setLayersOpen(false)}
      />
      <BottomToolbar
        tool={tool}
        onTool={(next) => {
          imagePlacement.cancel();
          canvas.changeTool(next);
        }}
        canUndo={canvas.history.past.length > 0}
        canRedo={canvas.history.future.length > 0}
        canRotate={!readOnly && editableSelection.length > 0}
        onUndo={() => dispatch({ type: "undo" })}
        onRedo={() => dispatch({ type: "redo" })}
        onRotate={() => {
          imagePlacement.cancel();
          canvas.rotateSelection();
        }}
      />
      <div className="canvas-status">
        <button
          type="button"
          onClick={canvas.resetZoom}
          title="Reset zoom to 100%"
          aria-label="Reset canvas zoom"
        >
          {Math.round(view.zoom * 100)}%
        </button>
        {canvas.selectedEdges.length > 0 && (
          <span>
            {canvas.selectedEdges.length}{" "}
            {canvas.selectedEdges.length === 1 ? "connection" : "connections"} selected
          </span>
        )}
      </div>
      
      <input
        ref={imagePlacement.inputRef}
        type="file"
        accept="image/*"
        aria-label="Choose an image"
        hidden
        onChange={imagePlacement.onChange}
      />
      {imagePlacement.uploading && (
        <div className="platform-image-upload">
          <span role="status">
            {imagePlacement.cancelling ? "Cancelling" : "Uploading"} {imagePlacement.uploading}…
          </span>
          <button
            type="button"
            onClick={imagePlacement.cancel}
            disabled={imagePlacement.cancelling}
          >
            Cancel image upload
          </button>
        </div>
      )}
      {imagePlacement.pending && (
        <div
          className="image-placement-cursor"
          style={{ left: imagePlacement.cursor.x + 12, top: imagePlacement.cursor.y + 12 }}
          role="status"
        >
          <Image
            src={imagePlacement.pending.src}
            alt=""
            width={imagePlacement.pending.width}
            height={imagePlacement.pending.height}
            unoptimized
          />
          <span>{imagePlacement.pending.name}</span>
          <small>Click to place · Esc to cancel</small>
        </div>
      )}
      {sharingOpen && (
        <ShareBoardDialog
          people={people||[]}
          title={document.title}
          onClose={() => setSharingOpen(false)}
        />
      )}
      <div
        className={`board-notice ${canvas.notice ? "is-visible" : ""}`}
        role="status"
        aria-live="polite"
      >
        {canvas.notice}
      </div>
    </main>
  );
}
