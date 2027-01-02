import {Camera37,cameraNotes45} from '../../../../Board37'
import {Motion} from '../../../Story'
import Angle42 from '../../../../Angle42'
import {apply51,linked51,writePlan51} from '../../../../mapLinks51'
import {AssetTags} from '../../../Extras41'
import {Audio39,Media39} from '../../../Audio39'
import { useState, useRef } from "react";
import { backendEnabled } from "@khp/platform/server-api";
import {
  saveReviewMediaBatch as saveMediaBatch,
  discardMediaBatch,
  mediaUrl,
} from "../project/storage";
import { canUploadToShot } from "../project/shotWorkflow";
import { PackageCheck } from "lucide-react";
import { Clapperboard, FileVideo, History, ChevronDown } from "lucide-react";
import type { PlatformSnapshot } from "../../lib/platform";
import {
  type Clip,
  type Command,
  currentVersion,
  type DropTarget,
  type Edit,
  type Project,
  timecode,
} from "../project/types";
import {
  canEditTimeline,
  stageColor,
  stageDefinitions,
  stageLabel,
  feedbackStatusLabel,
} from "../project/workflow";
import { commandReason } from "../timeline/timelineEdits";
import { DesignIcon, editTools } from "../ui/DesignIcon";
import HandToolButton from "../ui/HandToolButton";
import ShotLabel from "./ShotLabel";

const shotFields = ["Description", "Action", "Dialogue", "Camera", "Location"];
const formatDate = (date: number) =>
  new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

interface InfoProps {
  project: Project;
  clip: Clip | undefined;
  multiple: boolean;
  edit: Edit;
  author: string;
  actor?: PlatformSnapshot["actor"];
  pick: (target: DropTarget) => void;
  onVersionSelected?: () => void;
  readOnly?: boolean;
}

import { resequenceShots } from "../timeline/shotNaming";
export function InfoPanel({
  pick,
  project,
  clip,
  multiple,
  edit,
  author,
  actor,
  readOnly = false,
}: InfoProps) {
  const [renaming, rename] = useState<string | null>(null);
  const [addingCode,addCode]=useState(false)
  const [cameraText, setCameraText] = useState(""),
    [showDirections, setShowDirections] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    held = useRef(false);
  const [error, setError] = useState("");
  if (!clip || multiple)
    return (
      <div className="rv-empty">
        <Clapperboard />
        <strong>
          {multiple ? "Multiple clips selected" : "No clip selected"}
        </strong>
        <p>Select one timeline clip to see its shot information.</p>
      </div>
    );
  const selected = clip;
  const version = currentVersion(clip);
  const camera: Record<string, string> = {
    Wide: "W", "High angle":"HI","Low angle":"LO","Two-shot":"2S","Over the shoulder":"OTS",
    Medium: "M",
    "Close-up": "CU",
    Handheld: "HH",
    "Track left": "T ←",
    "Track right": "T →",
    "Track up": "T ↑",
    "Track down": "T ↓",
    "Track in": "T IN",
    "Track out": "T OUT",
    "Zoom in": "Z IN",
    "Zoom out": "Z OUT",
    "Wide → Medium": "W → M",
    "Medium → Close-up": "M → CU",
    "Close-up → Medium": "CU → M",
    "Medium → Wide": "M → W",
  };
  const shotId = clip.parentId ?? clip.id;
  const shot = project.shotDetails?.[shotId] ?? project.shots[clip.name] ?? {};
  const locked = project.layers.some(
    (layer) => layer.id === clip.layerId && layer.locked,
  );
  const canEdit =
    !locked &&
    !!actor &&
    (canEditTimeline(actor) ||
      (!backendEnabled &&
        actor.role === "Member" &&
        version?.authorId === actor.id));
  const stageAllowed =
    !!actor && !locked && ["Member", "Admin", "Executive"].includes(actor.role);
  function stageChange(value: string) {
    if (!stageAllowed || !version) return;
    edit(
      "Stage changed",
      "Changed " + selected.name + " to " + stageLabel(value, project),
      (draft) => {
        const target = draft.clips.find((entry) => entry.id === selected.id);
        const source = target?.versions.find(
          (entry) => entry.id === version.id,
        );
        if (target && source) {
          source.stage = value;
          target.editor = author;
          target.edited = Date.now();
        }
      },
      false,
      selected.id,
    );
  }
  return (
    <div className="rv-scroll rv-info rv-shot-info">
      <section className="rv-shot-summary"><Media39 clip={clip} version={version} edit={edit} allow={canEdit}/>
        <div className="rv-shot-title">
          {renaming !== null && actor && canEditTimeline(actor) && !locked ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parts = renaming
                  .trim()
                  .match(/^(\d+[a-z]*)[ _-]+(\d+)\s*([a-z]*)$/i);
                if (!parts) {
                  setError("Enter a code such as 6_2 B.");
                  return;
                }
                try {
                  if (
                    edit(
                      "Rename shot",
                      "Renamed " + selected.name,
                      (p) =>
                        resequenceShots(
                          p,
                          [selected.id],
                          parts[1].toUpperCase(),
                          +parts[2],
                          "manual",
                          parts[3],
                        ),
                      true,
                      selected.id,
                    )
                  ) {
                    rename(null);
                    setError("");
                  }
                } catch (err) {
                  setError(String(err));
                }
              }}
            >
              <input
                autoFocus
                aria-label="Shot code"
                value={renaming}
                onChange={(e) => rename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") rename(null);
                }}
              />
              <button type="submit">Save</button>
              <button type="button" onClick={() => rename(null)}>
                Cancel
              </button>
              {error && <small>{error}</small>}
            </form>
          ) : (
            <span
              title="Double-click to rename"
              onDoubleClick={() => rename(clip.name)}
            >
              <ShotLabel name={clip.name} large />
            </span>
          )}
        </div>
        <label className="rv-shot-field">
          Stage
          <div
            className="rv-current-stage"
            style={{ borderColor: stageColor(version?.stage, project) }}
          >
            <span
              style={{ backgroundColor: stageColor(version?.stage, project) }}
            />
            {version && stageAllowed ? (
              <select
                aria-label="Current shot stage"
                value={version.stage}
                onChange={(e) => stageChange(e.target.value)}
              >
                {stageDefinitions(project).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            ) : version ? (
              stageLabel(version.stage, project)
            ) : (
              "No source yet"
            )}
          </div>
        </label>
      </section>
      <section className="rv-shot-description">
        <Camera59 key={shotId} clip={clip} shot={shot} shotId={shotId} edit={edit} canEdit={canEdit}/>
        {shotFields.filter(f=>f!=="Camera").map((field) => (
          <label
            className="rv-shot-field"
            key={clip.id + field + (shot[field] ?? "")}
          >
            {field === "Camera" ? "Camera notes" : field}
            <textarea
              aria-label={field}
              rows={field === "Description" || field === "Dialogue" ? 3 : 2}
              defaultValue={shot[field] ?? ""}
              placeholder={
                canEdit ? "Add " + field.toLowerCase() + "…" : "Not added"
              }
              readOnly={!canEdit}
              onBlur={(event) => {
                const value = event.target.value;
                if (!canEdit || value === (shot[field] ?? "")) return;
                edit(
                  "Shot information edited",
                  "Updated " + field.toLowerCase() + " for " + clip.name,
                  (draft) => {
                    draft.shotDetails ??= {};
                    draft.shotDetails[shotId] ??= {
                      ...(draft.shots[clip.name] ?? {}),
                    };
                    draft.shotDetails[shotId][field] = value;
                    const target = draft.clips.find(
                      (item) => item.id === clip.id,
                    );
                    if (target) {
                      target.editor = author;
                      target.edited = Date.now();
                    }
                  },
                  false,
                  clip.id,
                );
              }}
            />
          </label>
        ))}
      </section>
      <details className="rv-source-details">
        <summary>
          <FileVideo size={14} />
          Source and timeline details
          <ChevronDown size={13} />
        </summary>
        <dl className="rv-facts">
          <dt>Shot name</dt>
          <dd>{clip.name}</dd>
          <dt>Timeline start</dt>
          <dd>{timecode(clip.start)}</dd>
          <dt>Timeline end</dt>
          <dd>{timecode(clip.start + clip.length)}</dd>
          <dt>Shot duration</dt>
          <dd>{timecode(clip.length)}</dd>
          <dt>Source in</dt>
          <dd>{timecode(clip.offset)}</dd>
          {version && (
            <>
              <dt>Active version</dt>
              <dd>
                V{clip.versions.indexOf(version) + 1} ·{" "}
                {version.displayName || stageLabel(version.stage, project)}
              </dd>
              <dt>Original filename</dt>
              <dd>{version.filename}</dd>
              <dt>Source duration</dt>
              <dd>{timecode(version.duration)}</dd>
              <dt>Resolution</dt>
              <dd>
                {version.width && version.height
                  ? version.width + " × " + version.height
                  : "Not recorded"}
              </dd>
              <dt>Uploaded by</dt>
              <dd>
                {version.author}
                <small>{formatDate(version.created)}</small>
              </dd>
            </>
          )}
          <dt>Last edited by</dt>
          <dd>
            {clip.editor || "Not recorded"}
            <small>{formatDate(clip.edited)}</small>
          </dd>
        </dl>
      </details>
      <VersionFiles
        {...{ project, clip, edit, actor, pick, author }}
        multiple={false}
      />
    </div>
  );
}

const actions = [
  {
    name: "Timeline",
    items: ["undo", "redo", "delete"],
  },
  {
    name: "Clip editing",
    items: [
      "split",
      "trim-left",
      "trim-right",
      "add-left",
      "add-right",
      "slip",
    ],
  },
  {
    name: "Placement",
    items: ["swap-left", "swap-right", "snap", "magnet", "rearrange"],
  },
] as const;

export function EditPanel({
  project,
  selected,
  activeLayerId,
  time,
  command,
  canUndo,
  canRedo,
  snap,
  handTool,
  toggleHandTool,
}: {
  project: Project;
  selected: string[];
  activeLayerId?: string;
  time: number;
  command: (cmd: Command) => void;
  canUndo: boolean;
  canRedo: boolean;
  snap: boolean;
  handTool: boolean;
  toggleHandTool: () => void;
}) {
  return (
    <div className="rv-scroll rv-edit">
      <div className="rv-edit-summary">
        <History size={15} />
        {selected.length
          ? `${selected.length} clip${selected.length === 1 ? "" : "s"} selected`
          : "No clips selected"}
        <time>{timecode(time)}</time>
      </div>
      {actions.map((group) => (
        <section key={group.name}>
          <h3>{group.name}</h3>
          {group.name === "Timeline" && (
            <HandToolButton active={handTool} toggle={toggleHandTool} />
          )}
          {group.items.map((id) => {
            const [icon, name] = editTools[id];
            const reason = commandReason(
              id,
              project,
              selected,
              time,
              canUndo,
              canRedo,
              activeLayerId,
            );
            return (
              <button
                type="button"
                className="rv-command"
                key={id}
                disabled={!!reason}
                title={reason || name}
                aria-pressed={id === "snap" ? snap : undefined}
                onClick={() => command(id)}
              >
                <DesignIcon name={icon} size={18} />
                <span>{name}</span>
                {id === "snap" && <small>{snap ? "On" : "Off"}</small>}
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
}

export function VersionFiles({
  project,
  clip,
  edit,
  actor,
  pick,
  versionId,
}: InfoProps & { versionId?: string }) {
  const [error, setError] = useState(""),
    [uploading, setUploading] = useState(false);
  if (!clip) return null;
  const selected = clip,
    version =
      clip.versions.find((v) => v.id === versionId) ?? currentVersion(clip),
    locked = project.layers.some((l) => l.id === clip.layerId && l.locked),
    canEdit = !!actor && canEditTimeline(actor);
  const delivery = version?.delivery;
  const files = [...(version?.projectFiles ?? [])];
  if (delivery)
    for (const file of [
      { id: delivery.master, name: delivery.masterName, kind: "High-res" },
      {
        id: delivery.source,
        name: delivery.sourceName,
        kind: "Project / docs",
      },
    ])
      if (file.id && !files.some((f) => f.id === file.id)) files.push(file);
  const master = files.findLast((f) => f.kind === "High-res"),
    source = files.findLast((f) => f.kind !== "High-res");
  return (
    <section className="sf-version-files">
      <strong>
        {version ? "Files · V" + (clip.versions.indexOf(version) + 1) : "Files"}
      </strong>{" "}
      {actor && !locked && canUploadToShot(project, clip.id, actor) && (
        <button
          type="button"
          onClick={() =>
            pick({
              kind: "version",
              clipId: clip.id,
              layerId: clip.layerId,
              time: clip.start,
            })
          }
        >
          Upload viewing version
        </button>
      )}
      {version && !backendEnabled && (
        <>
          <section className="rv-source-details sf-project-files">
            <strong>Attachments · {files.length}</strong>
            {canEdit &&
              version.projectFiles?.some(
                (f) => (f.video || f.image) && f.kind === "High-res",
              ) && (
                <label>
                  Timeline playback
                  <select
                    value={version.highResPreview || ""}
                    onChange={(e) => {
                      const value = e.target.value;
                      edit(
                        "Playback source",
                        "Changed playback source",
                        (p) => {
                          const v = p.clips
                            .find((c) => c.id === clip.id)
                            ?.versions.find((v) => v.id === version.id);
                          if (v) v.highResPreview = value || undefined;
                        },
                        false,
                        clip.id,
                      );
                    }}
                  >
                    <option value="">Viewing copy</option>
                    {version.projectFiles
                      .filter(
                        (f) => f.kind === "High-res" && (f.video || f.image),
                      )
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} · High-res
                        </option>
                      ))}
                  </select>
                  <small>High-res playback may be slower.</small>
                </label>
              )}
            {files.map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={async () => {
                  try {
                    const a = document.createElement("a");
                    a.href = await mediaUrl(f.id);
                    a.download = f.name;
                    a.click();
                  } catch {
                    setError("File unavailable on this device.");
                  }
                }}
              >
                {f.kind} · {f.name}
              </button>
            ))}
            {actor && !locked && canUploadToShot(project, clip.id, actor) && (
              <>
                {["High-res", "Project / docs"].map((kind) => (
                  <label key={kind}>
                    ↑ Upload {kind === "High-res" ? "high-res" : "project file"}
                    <input
                      type="file"
                      hidden
                      multiple
                      disabled={uploading}
                      onChange={async (e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        if (!files.length) return;
                        let ids: string[] = [];
                        setUploading(true);
                        setError("");
                        try {
                          ids = process.env.KHP_AUTH ? await parent.qStudio.uploadAttachments(files) : await saveMediaBatch(files);
                          if (
                            !edit(
                              "Project files",
                              "Added files to " + selected.name,
                              (d) => {
                                const v = d.clips
                                  .find((c) => c.id === selected.id)
                                  ?.versions.find((v) => v.id === version.id);
                                if (!v) throw Error("Version changed.");
                                v.projectFiles = [
                                  ...(v.projectFiles ?? []),
                                  ...files.map((file, i) => ({
                                    id: ids[i],
                                    name: file.name,
                                    video: file.type.startsWith("video/"),
                                    image: file.type.startsWith("image/"),
                                    kind,
                                  })),
                                ];
                              },
                              true,
                              selected.id,
                            )
                          )
                            throw Error("Cannot save attachments.");
                        } catch (err) {
                          if (ids.length) await discardMediaBatch(ids);
                          setError(String(err));
                        } finally {
                          setUploading(false);
                        }
                      }}
                    />
                  </label>
                ))}
                <small>
                  {uploading
                    ? "Saving…"
                    : process.env.KHP_AUTH ? "Saved in project files. Keep your originals." : "Stored in this browser. Keep your originals."}
                </small>
              </>
            )}
            {error && <p role="alert">{error}</p>}
          </section>
          <details className="rv-source-details sf-deliver" key={version.id}>
            <summary
              style={{ color: version.delivery ? "#177345" : undefined }}
            >
              <PackageCheck size={16} />
              {version.delivery ? "Delivered" : "Delivery files"}
            </summary>
            <p>Viewing copy · {version.filename}</p>
            {version.delivery ? (
              <p>
                Delivered · {version.delivery.masterName}{" "}
                {version.delivery.sourceName}
              </p>
            ) : (
              actor &&
              canUploadToShot(project, clip.id, actor) &&
              !locked &&
              (canEdit || version.authorId === actor.id) && (
                <button
                  type="button"
                  disabled={!master || version.reviewStatus !== "complete"}
                  onClick={() => {
                    if (!master) return;
                    edit(
                      "Delivered",
                      "Delivered " + clip.name,
                      (p) => {
                        const v = p.clips
                          .find((c) => c.id === clip.id)
                          ?.versions.find((v) => v.id === version.id);
                        if (!v || v.delivery || v.reviewStatus !== "complete")
                          throw Error("Check completed version.");
                        v.delivery = {
                          master: master.id,
                          masterName: master.name,
                          source: source?.id ?? "",
                          sourceName: source?.name ?? "",
                          at: Date.now(),
                        };
                      },
                      true,
                      clip.id,
                    );
                  }}
                >
                  {!master
                    ? "Upload high-res to deliver"
                    : version.reviewStatus !== "complete"
                      ? "Complete shot to deliver"
                      : "Deliver " + master.name}
                </button>
              )
            )}
          </details>
        </>
      )}
    </section>
  );
}

function Camera59({clip,shot,shotId,edit,canEdit}){
 const q=parent.qStudio, [tab,choose]=useState(''),[,refresh]=useState(0)
 const board=q.storySnapshot59(),script=q.script(),items=script.items||[]
 const row=board.shots.find(s=>s.id===(clip.storyId||shotId)||s.editClip===shotId)
 const src=row||{id:shotId,scene:clip.name.split('_')[0],location:shot.Location||'',categories41:shot.categories41||{},excluded:shot.excluded||[],tags:shot.tags59||[],characters:shot.people59||[],...shot.map59}
 const camera=shot.CameraCodes?.split('|').join(' | ')??src.camera??'',notes=shot.Camera??src.cameraNotes??''
 const people=src.characters||[],write=canEdit&&!q.view
 function update(fields,values={},data=null){
 if(!write)return
 if(row&&!q.storyReadOnly){
 const next=data||{...board,shots:board.shots.map(r=>r===row?{...r,...values}:r)}
 q.saveStory(next).catch(()=>{});refresh(n=>n+1)
 }
 edit('Camera','Updated '+clip.name,d=>{d.shotDetails??={};d.shotDetails[shotId]={...(d.shotDetails[shotId]||shot),...fields}},false,clip.id)
 }
 const patch=values=>update({tags59:values.tags,people59:values.characters,...(process.env.KHP_AUTH && {categories41:values.categories41??shot.categories41,excluded:values.excluded??shot.excluded})},values)
 return <section style={{display:'grid',gap:8,padding:'8px 0'}}>
 <label>Camera notes<textarea style={{width:'100%',font:'inherit'}} key={clip.id+notes} defaultValue={notes} readOnly={!write} onBlur={e=>{const v=e.target.value;if(v!==notes)update({Camera:v},{cameraNotes:v})}}/></label>
 <div className="cameraTabs51" style={{display:'flex',gap:4,flexWrap:'wrap'}}>{['Camera tools','Camera movement','Map'].map(n=><button key={n} type="button" aria-expanded={tab===n} onClick={()=>choose(tab===n?'':n)}>{n}</button>)}</div>
 {tab==='Camera tools'&&<fieldset disabled={!write}><Camera37 inline people={people} value={camera} set={v=>{
 const text=cameraNotes45(camera,v,notes,people)
 update({Camera:text,CameraCodes:v.split(' | ').join('|')},{camera:v,cameraNotes:text,panels:row?.panels.map(p=>({...p,camera:v}))})
 }}/></fieldset>}
 {tab==='Camera movement'&&<Motion panel={row?.panels[0]||shot.motion59||{duration:clip.length}} readOnly={!write} patch={v=>update({motion59:{...shot.motion59,...v}},{panels:row?.panels.map((p,i)=>i?p:{...p,...v})})}/>}
 {tab==='Map'&&<Angle42 inline shot={src} data={board} locked={!write||(q.storyReadOnly&&(!process.env.KHP_AUTH||!!row))} world={script.global46} items={items.filter(i=>!i.from42)} change={(fields,whole)=>{
 const linked=linked51({...src,cameraNotes:notes},fields)
 update({Camera:linked.cameraNotes,map59:{...shot.map59,...fields}},fields,row?apply51(board,row,fields,whole):null)
 }} putPlan={row?(key,v)=>update({}, {},writePlan51(board,key,v)):undefined}/>}
 <details><summary>Asset tags</summary><fieldset disabled={!write}><AssetTags items={items} s={src} patch={patch} load={()=>{}} apply={(name,s,v)=>patch({...v,tags:[...new Set([...(s.tags||[]),name])]})} open={n=>{const i=items.find(a=>a.name===n);if(i?.assetKey)window.open('/?'+new URLSearchParams({module:'writer',scope:q.scope,item:i.assetKey}),'_blank','noopener')}}/></fieldset></details>
 </section>
}
