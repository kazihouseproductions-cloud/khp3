import FilmBrowser from "./FilmBrowser";
import Filmstrip from "../timeline/Filmstrip";
import { useMediaUrl } from "../review/reviewCommon";
import {
  Film,
  Check,
  ChevronDown,
  ChevronRight,
  FileVideo,
  Folder,
  FolderOpen,
  FolderPlus,
  Grid2X2,
  List,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { type DragEvent, useMemo, useState } from "react";
import {
  type Edit,
  type Project,
  type Version,
  timecode,
} from "../project/types";
import {
  shotCode,
  stageColor,
  stageDefinitions,
  stageLabel,
} from "../project/workflow";
import {
  ALL_MEDIA,
  UNFILED_MEDIA,
  activeMediaFolder,
  binFolderAssignments,
  binFolderDragType,
  binSourceKey,
  binSources,
  binView,
  createMediaFolder,
  folderDescendants,
  mediaFolders,
  moveMediaFolder,
  moveMediaSources,
  orderedMediaFolders,
  removeMediaFolder,
  renameMediaFolder,
  sourcesInFolder,
  type BinView,
} from "../media/binOrganization";
import InlineName from "../ui/InlineName";
import { mediaDragType } from "../timeline/timelineInteraction";
import "./mediaBin.css";

function FilmPreview({
  version,
  strip,
  size,
}: {
  version: Version;
  strip: boolean;
  size: number;
}) {
  const [active, setActive] = useState(false);
  const url = useMediaUrl(active ? version.mediaId : undefined);
  const count = strip
    ? Math.max(2, Math.min(24, Math.ceil(version.duration / size)))
    : 1;
  return (
    <span
      className="sf-film"
      style={{ display: "flex", height: "100%", width: "100%" }}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect(),
          v = e.currentTarget.querySelector("video");
        if (v && v.readyState >= 1)
          v.currentTime = Math.max(
            0,
            Math.min(
              v.duration - 0.04,
              ((e.clientX - r.left) / r.width) * v.duration,
            ),
          );
      }}
    >
      {strip ? (
        <Filmstrip
          mediaId={version.mediaId}
          offset={0}
          length={version.duration}
          width={Math.min(1920, count * 80)}
          thumbnail={version.thumbnail}
        />
      ) : version.thumbnail ? (
        <img alt="" draggable={false} src={version.thumbnail} />
      ) : (
        <FileVideo size={17} />
      )}
      {url && (
        <video
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            background: "#121922",
            pointerEvents: "none",
          }}
          src={url}
          muted
          playsInline
          preload="auto"
        />
      )}
    </span>
  );
}
export type MediaBinProps = {
  onFiles: (files: File[]) => void;
  project: Project;
  edit: Edit;
  author: string;
  onPreview: (version: Version) => void;
  onInsert: (
    version: Version,
    target?: undefined,
    range?: { in: number; out: number },
    mode?: "insert",
  ) => void;
  onUpload?: () => void;
  canEdit?: boolean;
};

export default function MediaBin({
  project,
  edit,
  author,
  onPreview,
  onInsert,
  onUpload,
  onFiles,
  canEdit = false,
}: MediaBinProps) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [previewed, setPreviewed] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [manageFolder, setManageFolder] = useState(false);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const versions = useMemo(() => binSources(project), [project]);
  const folders = mediaFolders(project);
  const folderRows = orderedMediaFolders(project);
  const assignments = binFolderAssignments(project);
  const activeFolder = activeMediaFolder(project);
  const currentFolder = folders.find((folder) => folder.id === activeFolder);
  const mode = binView(project);
  const [icons, setIcons] = useState(135),
    [thumbs, setThumbs] = useState(true);
  const [marks, setMarks] = useState<
    Record<string, { in: number; out: number }>
  >({});
  const [size, setSize] = useState(3),
    [dropping, setDropping] = useState(false);
  const colors = (project.workspaceSettings?.folderColors ?? {}) as Record<
    string,
    string
  >;
  const selection = selected.filter((key) =>
    versions.some((version) => binSourceKey(version) === key),
  );
  const normalized = query.trim().toLocaleLowerCase();
  const visible = sourcesInFolder(project, versions, activeFolder).filter(
    (version) =>
      (!stage || version.stage === stage) &&
      (!normalized ||
        [
          version.displayName,
          version.filename,
          version.author,
          stageLabel(version.stage, project),
          shotCode(version.filename).label,
        ]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase()
          .includes(normalized)),
  );

  function save(action: string, change: (draft: Project) => void) {
    setError("");
    try {
      const saved = edit(action, action, change);
      if (!saved)
        setError(
          "The change could not be saved. Check your access and try again.",
        );
      return saved;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The change could not be saved.",
      );
      return false;
    }
  }
  function setView(view: BinView) {
    save("", (draft) => {
      draft.workspaceSettings = {
        ...draft.workspaceSettings,
        mediaBinView: view,
      };
    });
  }
  function openFolder(id: string) {
    if (
      save("", (draft) => {
        draft.workspaceSettings = {
          ...draft.workspaceSettings,
          mediaBinFolder: id,
        };
      })
    ) {
      setManageFolder(false);
      setNewFolder(null);
      setSelected([]);
    }
  }
  function move(keys: string[], id: string) {
    if (!canEdit || !keys.length) return;
    if (
      save("Media organized", (draft) =>
        moveMediaSources(draft, keys, id === UNFILED_MEDIA ? undefined : id),
      )
    )
      setSelected([]);
  }
  function folderDrop(event: DragEvent, id: string) {
    event.preventDefault();
    setDragOver(null);
    if (!canEdit) return;
    try {
      const keys: unknown = JSON.parse(
        event.dataTransfer.getData(binFolderDragType),
      );
      if (Array.isArray(keys) && keys.every((key) => typeof key === "string"))
        move(keys, id);
    } catch {
      setError("This item cannot be moved into the folder.");
    }
  }
  function preview(version: Version) {
    setPreviewed(binSourceKey(version));
    setError("");
    onPreview(version);
  }
  function rename(version: Version, name: string) {
    if (!canEdit) return;
    save("Media renamed", (draft) => {
      const sameMedia = (entry: Version) =>
        binSourceKey(entry) === binSourceKey(version);
      for (const entry of draft.mediaBin ?? [])
        if (sameMedia(entry.version)) entry.version.displayName = name;
      for (const clip of [
        ...draft.clips,
        ...(draft.sequences ?? []).flatMap((sequence) => sequence.clips),
      ])
        for (const entry of clip.versions)
          if (sameMedia(entry)) {
            entry.displayName = name;
            clip.editor = author;
            clip.edited = Date.now();
          }
    });
  }
  function folderButton(id: string, name: string, count: number, depth = 0) {
    return (
      <button
        type="button"
        key={id}
        className="sfmb-folder"
        data-active={activeFolder === id || undefined}
        data-drop={dragOver === id || undefined}
        onContextMenu={(e) => {
          if (canEdit && folders.some((f) => f.id === id)) {
            e.preventDefault();
            openFolder(id);
            setManageFolder(true);
          }
        }}
        style={{
          paddingLeft: 10 + depth * 13,
          borderLeft: "4px solid " + (colors[id] || "transparent"),
        }}
        aria-current={activeFolder === id ? "page" : undefined}
        onClick={() => openFolder(id)}
        onDragOver={(event) => {
          if (
            canEdit &&
            id !== ALL_MEDIA &&
            event.dataTransfer.types.includes(binFolderDragType)
          ) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDragOver(id);
          }
        }}
        onDragLeave={() => setDragOver(null)}
        onDrop={(event) => {
          if (id !== ALL_MEDIA) folderDrop(event, id);
        }}
      >
        {activeFolder === id ? <FolderOpen size={13} /> : <Folder size={13} />}
        <span>{name}</span>
        <small>{count}</small>
      </button>
    );
  }
  return (
    <aside
      className="sf-media-bin"
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (canEdit && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDropping(false);
      }}
      onDrop={(e) => {
        setDropping(false);
        if (canEdit && e.dataTransfer.files.length) {
          e.preventDefault();
          e.stopPropagation();
          onFiles(Array.from(e.dataTransfer.files));
        }
      }}
      aria-label="Project media bin"
    >
      <section className="sfmb-folders" aria-label="Media folders">
        <div className="sfmb-folders-heading">
          <button
            type="button"
            aria-expanded={foldersOpen}
            onClick={() => setFoldersOpen((value) => !value)}
          >
            {foldersOpen ? (
              <ChevronDown size={12} />
            ) : (
              <ChevronRight size={12} />
            )}
            Folders
          </button>
          {canEdit && (
            <button
              type="button"
              aria-label="Create media folder"
              title={
                currentFolder
                  ? `New folder inside ${currentFolder.name}`
                  : "New folder"
              }
              onClick={() => {
                setFoldersOpen(true);
                setNewFolder("");
                setManageFolder(false);
              }}
            >
              <FolderPlus size={14} />
            </button>
          )}
        </div>
        {foldersOpen && (
          <div className="sfmb-folder-tree">
            {folderButton(ALL_MEDIA, "All media", versions.length)}
            {folderButton(
              UNFILED_MEDIA,
              "Unfiled",
              sourcesInFolder(project, versions, UNFILED_MEDIA).length,
            )}
            {folderRows.map((folder) =>
              folderButton(
                folder.id,
                folder.name,
                sourcesInFolder(project, versions, folder.id).length,
                folder.depth,
              ),
            )}
          </div>
        )}
        {newFolder !== null && (
          <form
            className="sfmb-folder-create"
            onSubmit={(event) => {
              event.preventDefault();
              if (!canEdit) return;
              if (
                save("Media folder created", (draft) => {
                  const id = createMediaFolder(
                    draft,
                    newFolder,
                    currentFolder?.id,
                  );
                  draft.workspaceSettings = {
                    ...draft.workspaceSettings,
                    mediaBinFolder: id,
                  };
                })
              )
                setNewFolder(null);
            }}
          >
            <label>
              {currentFolder ? `Inside ${currentFolder.name}` : "New folder"}
              <input
                autoFocus
                aria-label="New media folder name"
                value={newFolder}
                maxLength={80}
                onChange={(event) => setNewFolder(event.target.value)}
                placeholder="Folder name"
              />
            </label>
            <button
              type="submit"
              disabled={!newFolder.trim()}
              aria-label="Save new media folder"
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              aria-label="Cancel creating folder"
              onClick={() => setNewFolder(null)}
            >
              <X size={14} />
            </button>
          </form>
        )}
      </section>
      <div className="sfmb-location">
        <strong>
          {currentFolder?.name ??
            (activeFolder === UNFILED_MEDIA ? "Unfiled" : "All media")}
        </strong>
        <span>{visible.length}</span>
        {currentFolder && canEdit && (
          <button
            type="button"
            aria-label="Manage current media folder"
            title="Folder settings"
            aria-expanded={manageFolder}
            onClick={() => setManageFolder((value) => !value)}
          >
            <MoreHorizontal size={15} />
          </button>
        )}
      </div>
      {manageFolder && currentFolder && canEdit && (
        <div className="sfmb-folder-settings">
          <input
            type="color"
            title="Folder color"
            value={colors[currentFolder.id] || "#3888ac"}
            onChange={(e) =>
              save("Folder color", (p) => {
                p.workspaceSettings = {
                  ...p.workspaceSettings,
                  folderColors: {
                    ...colors,
                    [currentFolder.id]: e.target.value,
                  },
                };
              })
            }
          />
          <label>
            Name
            <InlineName
              value={currentFolder.name}
              className="sfmb-folder-name"
              maxLength={80}
              label="Rename media folder"
              onSave={(name) =>
                save("Media folder renamed", (draft) =>
                  renameMediaFolder(draft, currentFolder.id, name),
                )
              }
            />
          </label>
          <label>
            Inside
            <select
              value={currentFolder.parentId ?? ""}
              aria-label="Move folder inside"
              onChange={(event) =>
                save("Media folder moved", (draft) =>
                  moveMediaFolder(
                    draft,
                    currentFolder.id,
                    event.target.value || undefined,
                  ),
                )
              }
            >
              <option value="">Media root</option>
              {folderRows
                .filter(
                  (folder) =>
                    !folderDescendants(folders, currentFolder.id).has(
                      folder.id,
                    ),
                )
                .map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.path}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            title="Keep sources and subfolders in its parent"
            onClick={() => {
              if (
                save("Media folder removed", (draft) =>
                  removeMediaFolder(draft, currentFolder.id),
                )
              )
                setManageFolder(false);
            }}
          >
            <Trash2 size={12} />
            Remove folder, keep media
          </button>
        </div>
      )}
      <header className="sfmb-header">
        <div>
          <FolderOpen size={16} />
          <h2>Media</h2>
          <span>{versions.length}</span>
        </div>
        <div className="sfmb-header-tools">
          <button
            type="button"
            aria-label="Show media grid"
            aria-pressed={mode === "grid"}
            title="Grid view"
            onClick={() => setView("grid")}
          >
            <Grid2X2 size={14} />
          </button>
          <button
            type="button"
            aria-label="Show media list"
            aria-pressed={mode === "list"}
            title="List view"
            onClick={() => setView("list")}
          >
            <List size={15} />
          </button>
          <button
            type="button"
            title="Filmstrips"
            aria-pressed={mode === "strip"}
            onClick={() => setView("strip")}
          >
            <Film size={15} />
          </button>
          {onUpload && (
            <button
              type="button"
              onClick={onUpload}
              aria-label="Upload files to media bin"
              title="Upload files"
            >
              <Upload size={15} />
            </button>
          )}
        </div>
      </header>
      <div className="sf-compact-find">
        {" "}
        <div className="sfmb-search">
          <Search size={14} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search media"
            placeholder="Search media…"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear media search"
              onClick={() => setQuery("")}
            >
              <X size={13} />
            </button>
          )}
        </div>
        {mode === "grid" && (
          <input
            type="range"
            min={72}
            max={300}
            step={4}
            value={icons}
            aria-label="Icon size"
            onChange={(e) => setIcons(+e.target.value)}
          />
        )}
        {mode === "list" && (
          <button
            type="button"
            aria-pressed={thumbs}
            onClick={() => setThumbs(!thumbs)}
          >
            Pictures
          </button>
        )}
        {mode === "strip" && (
          <input
            type="range"
            min={1}
            max={12}
            aria-label="Seconds per thumbnail"
            title="Seconds per thumbnail"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          />
        )}
      </div>{" "}
      <div className="sfmb-filter">
        <select
          value={stage}
          aria-label="Filter media by stage"
          onChange={(event) => setStage(event.target.value)}
        >
          <option value="">All stages</option>
          {stageDefinitions(project).map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
        {canEdit && visible.length > 0 && (
          <button
            type="button"
            onClick={() => setSelected(visible.map(binSourceKey))}
          >
            Select all
          </button>
        )}
      </div>
      {selection.length > 0 && canEdit && (
        <div className="sfmb-selection">
          <strong>{selection.length} selected</strong>
          <select
            aria-label="Move selected media to folder"
            value=""
            onChange={(event) => move(selection, event.target.value)}
          >
            <option value="" disabled>
              Move to…
            </option>
            <option value={UNFILED_MEDIA}>Unfiled</option>
            {folderRows.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.path}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Clear media selection"
            onClick={() => setSelected([])}
          >
            <X size={12} />
          </button>
        </div>
      )}
      {error && (
        <p className="sfmb-error" role="alert">
          {error}
        </p>
      )}
      <div className="sfmb-scroll">
        {mode === "strip" ? (
          <FilmBrowser
            versions={visible}
            size={size}
            canEdit={canEdit}
            insert={(v, r) => onInsert(v, undefined, r, "insert")}
            selected={selection}
            choose={setSelected}
            preview={preview}
          />
        ) : (
          <div
            className={mode === "grid" ? "sfmb-grid" : "sfmb-list"}
            data-pictures={thumbs}
            style={
              mode === "grid"
                ? {
                    gridTemplateColumns:
                      "repeat(auto-fill,minmax(min(" + icons + "px,100%),1fr))",
                  }
                : undefined
            }
          >
            {mode === "list" && (
              <div className="sf-data-line">
                <b>Clip</b>
                <b>Uploaded</b>
                <b>By</b>
                <b>Length</b>
                <b>FPS</b>
                <b>Resolution</b>
                <b>Stage</b>
              </div>
            )}
            {visible.map((version) => {
              const key = binSourceKey(version),
                title = version.displayName || version.filename,
                code = shotCode(version.filename),
                chosen = selection.includes(key);
              return (
                <article
                  className="sfmb-card"
                  data-selected={previewed === key || chosen || undefined}
                  key={key}
                  title={`${title} · ${version.author}${assignments[key] ? ` · ${folderRows.find((folder) => folder.id === assignments[key])?.path ?? ""}` : ""}`}
                >
                  <button
                    type="button"
                    className="sfmb-thumbnail"
                    onPointerMove={(e) => {
                      const node = e.currentTarget,
                        r = node.getBoundingClientRect(),
                        frac = Math.max(
                          0,
                          Math.min(1, (e.clientX - r.left) / r.width),
                        );
                      node.dataset.at = String(frac * version.duration);
                      node.style.setProperty("--skim", frac * 100 + "%");
                    }}
                    onKeyDown={(e) => {
                      if (mode !== "grid" || e.ctrlKey || e.metaKey || e.altKey)
                        return;
                      const k = e.key.toLowerCase(),
                        r = marks[key] ?? { in: 0, out: version.duration },
                        at = Number(e.currentTarget.dataset.at || 0);
                      if (!["i", "o", "enter"].includes(k)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      if (k === "enter") {
                        if (canEdit) onInsert(version, undefined, r, "insert");
                        return;
                      }
                      setMarks({
                        ...marks,
                        [key]:
                          k === "i"
                            ? {
                                ...r,
                                in: Math.max(0, Math.min(at, r.out - 0.04)),
                              }
                            : {
                                ...r,
                                out: Math.min(
                                  version.duration,
                                  Math.max(r.in + 0.04, at),
                                ),
                              },
                      });
                    }}
                    title={
                      canEdit
                        ? `Preview ${title}, or drag to a folder or timeline`
                        : `Preview ${title}`
                    }
                    aria-label={`Preview source: ${title}`}
                    onClick={(e) => {
                      if (canEdit) {
                        const a = visible.findIndex(
                            (v) => binSourceKey(v) === previewed,
                          ),
                          b = visible.indexOf(version);
                        if (e.shiftKey && a >= 0) {
                          setSelected(
                            visible
                              .slice(Math.min(a, b), Math.max(a, b) + 1)
                              .map(binSourceKey),
                          );
                          return;
                        }
                        if (e.metaKey || e.ctrlKey) {
                          setSelected(
                            chosen
                              ? selection.filter((k) => k !== key)
                              : [...selection, key],
                          );
                          return;
                        }
                        setSelected([key]);
                      }
                      preview(version);
                    }}
                    style={{
                      borderColor: stageColor(version.stage, project),
                    }}
                    draggable={canEdit}
                    onDragStart={(event) => {
                      if (!canEdit) {
                        event.preventDefault();
                        return;
                      }
                      event.dataTransfer.setData(
                        mediaDragType,
                        JSON.stringify({ mediaId: version.mediaId }),
                      );
                      event.dataTransfer.setData(
                        binFolderDragType,
                        JSON.stringify(chosen ? selection : [key]),
                      );
                      if (marks[key])
                        event.dataTransfer.setData(
                          "application/x-sceneflow-source-range",
                          JSON.stringify(marks[key]),
                        );
                      event.dataTransfer.effectAllowed = "copyMove";
                    }}
                  >
                    <FilmPreview version={version} strip={false} size={size} />
                    {mode === "grid" && (
                      <>
                        <i className="sf-skim" />
                        {marks[key] && (
                          <i
                            className="sf-range"
                            style={{
                              left:
                                (marks[key].in / version.duration) * 100 + "%",
                              right:
                                (1 - marks[key].out / version.duration) * 100 +
                                "%",
                            }}
                          />
                        )}
                      </>
                    )}
                    {code.shot && (
                      <span className="sfmb-shot">{code.label}</span>
                    )}
                  </button>
                  <div className="sfmb-card-info">
                    <InlineName
                      value={title}
                      className="sfmb-name"
                      maxLength={160}
                      readOnly={!canEdit}
                      label={`Media name: ${title}`}
                      onSave={(name) => rename(version, name)}
                    />
                    {mode === "list" && (
                      <>
                        <span>
                          {new Date(version.created).toLocaleDateString()}
                        </span>
                        <span>{version.author}</span>
                        <span>{version.duration.toFixed(2)}s</span>
                        <span>{version.frameRate || "—"}</span>
                        <span>
                          {version.width && version.height
                            ? version.width + "×" + version.height
                            : "—"}
                        </span>
                      </>
                    )}
                    <div className="sfmb-card-meta">
                      <span
                        className="sfmb-stage"
                        style={{ color: stageColor(version.stage, project) }}
                      >
                        {stageLabel(version.stage, project)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!visible.length && (
          <div className="sfmb-empty">
            <FileVideo size={28} />
            <strong>
              {versions.length ? "No media in this view" : "Your source media"}
            </strong>
            <p>
              {query || stage
                ? "Try another name or stage."
                : currentFolder
                  ? "Move sources here with the selection menu, or drag them onto this folder."
                  : "Upload footage, preview a source, then mark the part you want to insert."}
            </p>
            {!versions.length && onUpload && (
              <button type="button" onClick={onUpload}>
                <Upload size={14} />
                Upload media
              </button>
            )}
          </div>
        )}
      </div>
      <footer className="sfmb-footer">
        {canEdit
          ? "Preview to mark In / Out. Drag sources to folders or the timeline."
          : "Open a source to preview. Switch to Edit to organize or insert."}
      </footer>
    </aside>
  );
}
