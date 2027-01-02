import {
  Check,
  Circle,
  ThumbsUp,
  Star,
  ChevronDown,
  ChevronRight,
  Download,
  Maximize2,
  Plus,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import type { Edit, Feedback, Project, ReviewStatus } from "../project/types";
import { currentVersion, timecode } from "../project/types";
import {
  feedbackStatusLabel,
  shotCode,
  stageColor,
  stageDefinitions,
  stageLabel,
} from "../project/workflow";
import {
  addShotColumn,
  canManageShots,
  canUploadToShot,
  readShotWorkflow,
  setRestrictedShotView,
  setShotReviewStatus,
  shotKey,
  shotReviewStatus,
  shotSheet,
  shotWorkflow,
  writeShotCell,
  writeShotWorkflow,
  type ShotActor,
} from "../project/shotWorkflow";
import "./shotList.css";

const statusColors: Record<ReviewStatus, string> = {
  pending: "#d78531",
  done: "#469de4",
  approved: "#80b96c",
  complete: "#39a879",
};
const date = (created?: number) =>
  created
    ? new Date(created).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";
const shortDate = (created: number) =>
  new Date(created).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

export default function ShotList({
  project,
  directory,
  inspect,
  jump,
  actor,
  edit,
  onFeedback,
  addFeedback,
  upload,
  notify,
}: {
  project: Project;
  directory: readonly { id: string; name: string; role?: string }[];
  inspect: (id: string) => void;
  jump: (id: string) => void;
  actor?: ShotActor;
  edit?: Edit;
  onFeedback?: (id: string) => void;
  upload?: (c: Project["clips"][number]) => void;
  addFeedback?: (clipId: string) => void;
  notify?: (message: string) => void;
}) {
  const [filter, setFilter] = useState(actor?.role==="Member"?"mine":"all");
  const [, refreshWork]=useState(0)
  useEffect(()=>{
    if(!process.env.KHP_AUTH)return
    const update=()=>refreshWork(n=>n+1)
    parent.addEventListener("khp:work",update)
    return ()=>parent.removeEventListener("khp:work",update)
  },[])
  const [sheetMode,mode]=useState("Shots")
  const lastPick=useRef("")
  const [height,setHeight]=useState(42)
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [scope, setScope] = useState<Record<string, string>>({});
  const [addingColumn, setAddingColumn] = useState(false);
  const [columnName, setColumnName] = useState("");
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [accessOpen, setAccessOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const canManage = !!edit && !!actor && canManageShots(actor);
  const sheet = shotSheet(project);
  const restrictions = shotWorkflow(project).restrictedUsers;
  const people = directory.filter((person) => !!person.id);
  const supervisors = people.filter(
    (person) => person.role === "Admin" || person.role === "Executive",
  );
  const personName = (id?: string) =>
    people.find((person) => person.id === id)?.name ||
    (id ? "Unavailable person" : "Unassigned");
  const rows = project.clips
    .filter((clip) => !clip.parentId && !clip.spacer)
    .sort((a, b) => a.start - b.start)
    .map((clip) => {
      const version = currentVersion(clip);
      const latest = [...clip.versions].sort(
        (a, b) => b.created - a.created,
      )[0];
      const childIds = new Set(
        project.clips
          .filter((entry) => entry.id === clip.id || entry.parentId === clip.id)
          .map((entry) => entry.id),
      );
      const notes = project.feedback
        .filter((item) => childIds.has(item.clipId) && item.status !== "draft")
        .sort((a, b) => a.sourceTime - b.sourceTime || a.created - b.created);
      const record = readShotWorkflow(project, clip);
      return {
        clip,
        version,
        latest,
        notes,
        record,
        code: shotCode(clip.name).label,
        stage: version
          ? stageLabel(version.stage, project)
          : stageLabel(
              record.plannedStage ||
                (record.assigneeId ? "Not Set" : "Unassigned"),
              project,
            ),
        status: shotReviewStatus(project, clip),
        assigned: personName(record.assigneeId),
        uploaded: latest?.authorId
          ? personName(latest.authorId)
          : latest?.author || "",
        count: notes.filter((note) => note.status === "pending").length,
      };
    });
  const shown = rows
    .filter(
      (row) =>
        filter === "all" ||
        (filter === "mine" && row.record.assigneeId === actor?.id) ||
        (filter === "returned" &&
          row.notes.some((n) => n.reverted && n.status === "pending")) ||
        row.status === filter ||
        (filter.startsWith("dept:") &&
          row.notes.some((n) => n.department === filter.slice(5))),
    )
    .filter((row) =>
      [
        row.code,
        row.stage,
        feedbackStatusLabel(row.status),
        row.assigned,
        row.uploaded,
        row.record.notes,
        ...row.notes.map((note) => note.text),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  function save(
    message: string,
    change: (draft: Project) => void,
    clipId?: string,
  ) {
    if (!canManage) return;
    try {
      if (edit?.("Shot information updated", message, change, false, clipId))
        setError("");
    } catch (reason) {
      const message =
        reason instanceof Error
          ? reason.message
          : "Could not save the shot information.";
      setError(message);
      notify?.(message);
    }
  }
  function addColumn() {
    if (!columnName.trim()) return;
    save(`Added ${columnName.trim()} column`, (draft) =>
      addShotColumn(draft, columnName),
    );
    setAddingColumn(false);
    setColumnName("");
  }
  function toggle(id: string) {
    setExpanded((values) =>
      values.includes(id)
        ? values.filter((value) => value !== id)
        : [...values, id],
    );
  }
  function feedbackLabel(note: Feedback) {
    return (
      note.text.trim() || (note.kind === "voice" ? "Voice note" : "Drawing")
    );
  }
  const targets = shown.filter((r) => picked.includes(r.clip.id));
  function bulk(
    key: "assigneeId" | "supervisorId" | "uploadDate",
    value: string,
  ) {
    save("Updated " + targets.length + " shots", (p) => {
      for (const row of targets)
        writeShotWorkflow(p, row.clip.id, { [key]: value || undefined });
    });
  }
  const permissions = (row: (typeof rows)[number]) =>
    Array.from(
      new Set(
        [
          row.record.assigneeId,
          row.record.supervisorId,
          row.version?.authorId,
          ...(row.record.uploaders ?? []),
        ].filter((id): id is string => !!id),
      ),
    );
  function exportCsv() {
    const cell = (value: unknown) => {
      const text = String(value ?? "");
      return `"${(/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
    };
    const csv = [
      [
        "Shot",
        "Stage",
        "Status",
        "Assigned to",
        "Upload due",
        "Upload permission",
        "Uploaded by",
        "Supervisor",
        "Version",
        "Uploaded",
        "Movie in",
        "Length",
        "Open feedback",
        "Notes",
        "Feedback",
        ...sheet.columns.map((column) => column.label),
      ],
      ...rows.map((row) => [
        row.code,
        row.stage,
        feedbackStatusLabel(row.status),
        row.assigned,
        row.record.uploadDate,
        permissions(row).map(personName).join(", "),
        row.uploaded,
        personName(row.record.supervisorId),
        row.version
          ? row.clip.versions.findIndex(
              (version) => version.id === row.version!.id,
            ) + 1
          : "",
        date(row.latest?.created),
        timecode(row.clip.start),
        timecode(row.clip.length),
        row.count,
        row.record.notes || "",
        row.notes
          .map(
            (note) =>
              `${feedbackStatusLabel(note.status)}: ${feedbackLabel(note)} (${note.author}, ${date(note.created)})`,
          )
          .join("\n"),
        ...sheet.columns.map(
          (column) => sheet.cells[shotKey(row.clip)]?.[column.id] || "",
        ),
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.title.replace(/[^a-z0-9_-]/gi, "_")}-shot-list.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const toolbar = () => (
    <div className="sf-shot-sheet-toolbar">
      {canManage && targets.length > 0 && (
        <div className="sf-bulk">
          <strong>{targets.length} selected</strong>
          {(["assigneeId", "supervisorId"] as const).map((key) => (
            <select
              key={key}
              value="-"
              onChange={(e) => bulk(key, e.currentTarget.value)}
            >
              <option disabled value="-">
                {key === "assigneeId" ? "Assign to…" : "Supervisor…"}
              </option>
              <option value="">Unassigned</option>
              {(key === "assigneeId" ? people : supervisors).map((person) => (
                <option value={person.id} key={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          ))}
          <label>
            Upload due{" "}
            <input
              type="date"
              value={
                targets.every(
                  (r) => r.record.uploadDate === targets[0].record.uploadDate,
                )
                  ? (targets[0].record.uploadDate ?? "")
                  : ""
              }
              onChange={(e) => bulk("uploadDate", e.currentTarget.value)}
            />
          </label>
          <button type="button" onClick={() => setPicked([])}>
            Clear selection
          </button>
        </div>
      )}
      <button
        type="button"
        aria-pressed={!!expanded.length} onClick={() =>
          setExpanded(expanded.length ? [] : shown.map((r) => r.clip.id))
        }
      >
        {expanded.length ? "Hide" : "Show"} feedback
      </button>
      <select
        aria-label="Filter shots"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      >
        <option value="all">All shots</option>
        <option value="mine">Assigned to me</option>
        <option value="returned">Reverted</option>
        {(["pending", "done", "approved", "complete"] as const).map((s) => (
          <option key={s} value={s}>
            {feedbackStatusLabel(s)}
          </option>
        ))}
        {[
          ...new Set(project.feedback.map((f) => f.department).filter(Boolean)),
        ].map((d) => (
          <option key={d} value={"dept:" + d}>
            {d}
          </option>
        ))}
      </select>
      {canManage && (
        <button
          type="button"
          onClick={() => setAddingColumn((value) => !value)}
        >
          <Plus size={14} />
          Column
        </button>
      )}
      {canManage && (
        <button
          type="button"
          title="Shot access and assignments"
          onClick={() => setAccessOpen((value) => !value)}
        >
          <Settings2 size={14} />
        </button>
      )}
    </div>
  );
  const columnForm = () =>
    addingColumn && (
      <form
        className="sf-shot-column-form"
        onSubmit={(event) => {
          event.preventDefault();
          addColumn();
        }}
      >
        <input
          aria-label="New column name"
          placeholder="Column name"
          maxLength={80}
          value={columnName}
          onChange={(event) => setColumnName(event.target.value)}
        />
        <button type="submit" disabled={!columnName.trim()}>
          Add
        </button>
        <button type="button" onClick={() => setAddingColumn(false)}>
          <X size={14} />
        </button>
      </form>
    );
  const access = () =>
    canManage &&
    accessOpen && (
      <section className="sf-shot-access">
        <strong>Assigned shots only</strong>
        <p>
          Selected members see their assignments and explicitly allowed shots in
          this workspace. Supervisors keep the full project view.
        </p>
        {people
          .filter((person) => person.role === "Member")
          .map((person) => (
            <label key={person.id}>
              <input
                type="checkbox"
                checked={restrictions.includes(person.id)}
                onChange={(event) =>
                  save(`Updated ${person.name}'s shot view`, (draft) =>
                    setRestrictedShotView(
                      draft,
                      person.id,
                      event.target.checked,
                    ),
                  )
                }
              />
              {person.name}
            </label>
          ))}
      </section>
    );
  const table = () => (
    <div className="sf-shot-table-scroll">
      <table>
        <thead>
          <tr>
            {canManage && (
              <th className="sf-pick">
                <input
                  type="checkbox"
                  aria-label="Select all filtered shots"
                  checked={!!shown.length && targets.length === shown.length}
                  onChange={(e) =>
                    setPicked(
                      e.target.checked ? shown.map((r) => r.clip.id) : [],
                    )
                  }
                />
              </th>
            )}
            <th>Shot</th>
            <th>Stage</th>
            <th>Status</th>
            <th>Assigned to</th>
            <th>Upload due</th>
            <th>Upload permission</th>
            <th>Uploaded by</th>
            <th>Supervisor</th>
            <th>Version</th>
            <th>Uploaded</th>
            <th>TC</th>
            <th>Feedback</th>
            <th>Notes</th>
            {sheet.columns.map((column) => (
              <th key={column.id}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const selectedScope = scope[row.clip.id] ?? "active";
            const notes = row.notes.filter(
              (note) =>
                selectedScope === "all" ||
                (selectedScope === "active" &&
                  note.versionId ===
                    project.clips.find((c) => c.id === note.clipId)?.active) ||
                note.versionId === selectedScope,
            );
            return (
              <Fragment key={row.clip.id}>
                <tr
                  className={
                    expanded.includes(row.clip.id) ? "is-expanded" : ""
                  }
                >
                  {canManage && (
                    <td className="sf-pick">
                      <input
                        type="checkbox"
                        aria-label={"Select " + row.code}
                        checked={picked.includes(row.clip.id)}
                        onClick={e=>{
                          if(e.shiftKey&&lastPick.current){
                            const a=shown.findIndex(r=>r.clip.id===lastPick.current),b=shown.indexOf(row)
                            if(a>=0){const ids=shown.slice(Math.min(a,b),Math.max(a,b)+1).map(r=>r.clip.id)
                            const checked=e.currentTarget.checked
                            queueMicrotask(()=>setPicked(old=>checked?[...new Set([...old,...ids])]:old.filter(id=>!ids.includes(id))))}
                          }
                          lastPick.current=row.clip.id
                        }}
                        onChange={(e) =>
                          setPicked(
                            e.target.checked
                              ? [...picked, row.clip.id]
                              : picked.filter((id) => id !== row.clip.id),
                          )
                        }
                      />
                    </td>
                  )}
                  <td className="sf-shot-code-cell">
                    {row.notes.length > 0 ? (
                      <>
                        <button
                          type="button"
                          aria-label={`${expanded.includes(row.clip.id) ? "Hide" : "Show"} feedback for ${row.code}`}
                          aria-expanded={expanded.includes(row.clip.id)}
                          onClick={() => toggle(row.clip.id)}
                        >
                          {expanded.includes(row.clip.id) ? (
                            <ChevronDown size={15} />
                          ) : (
                            <ChevronRight size={15} />
                          )}
                        </button>
                      </>
                    ) : (
                      <span style={{ display: "inline-block", width: 24 }} />
                    )}
                    <button
                      type="button"
                      title={`Go to shot ${row.code}`}
                      onClick={() => {
                        inspect(row.clip.id);
                        jump(row.clip.id);
                        dialog.current?.close();
                      }}
                    >
                      {row.code}
                      {row.version?.timingPending ? " · Timing!" : ""}
                    </button>
                    {row.notes.some(
                      (n) => n.reverted && n.status === "pending",
                    ) && (
                      <b title="Reverted feedback" style={{ color: "#c23045" }}>
                        !
                      </b>
                    )}
                    {actor && canUploadToShot(project, row.clip.id, actor) && (
                      <button
                        type="button"
                        title="Upload version"
                        onClick={() => {
                          dialog.current?.close();
                          upload?.(row.clip);
                        }}
                      >
                        ↑
                      </button>
                    )}
                  </td>
                  <td>
                    {(row.version || canManage) &&
                    actor &&
                    ["Member", "Admin", "Executive"].includes(actor.role) ? (
                      <select
                        aria-label={"Stage for " + row.code}
                        style={{
                          color: stageColor(
                            row.version?.stage ||
                              row.record.plannedStage ||
                              (row.record.assigneeId
                                ? "Not Set"
                                : "Unassigned"),
                            project,
                          ),
                        }}
                        value={
                          row.version?.stage ||
                          row.record.plannedStage ||
                          (row.record.assigneeId ? "Not Set" : "Unassigned")
                        }
                        onChange={(e) => {
                          const value = e.target.value;
                          edit?.(
                            "Stage changed",
                            "Changed stage on " + row.code,
                            (p) => {
                              const v = p.clips
                                .find((c) => c.id === row.clip.id)
                                ?.versions.find(
                                  (v) => v.id === row.version?.id,
                                );
                              if (v) v.stage = value;
                              else if (!row.version)
                                writeShotWorkflow(p, row.clip.id, {
                                  plannedStage: value,
                                });
                            },
                            false,
                            row.clip.id,
                          );
                        }}
                      >
                        {!stageDefinitions(project).some(
                          (d) => d.id === "Unassigned",
                        ) && <option value="Unassigned">Unassigned</option>}
                        {stageDefinitions(project).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span
                        style={{ display: "inline-block", paddingInline: 6 }}
                      >
                        {row.stage}
                      </span>
                    )}
                  </td>
                  <td>
                    <button type="button" className="desk-shot" disabled={process.env.KHP_AUTH && (!parent.qStudio.workReady() || (parent.qStudio.view && !parent.qStudio.hasTask(row.clip.id)))} onClick={()=>parent.qStudio.shot(row.clip.id)}>{parent.qStudio.hasTask(row.clip.id)?"Open task":"Make task"}</button>
                    {canManage ? (
                      <select
                        aria-label={`Status of shot ${row.code}`}
                        style={{ color: statusColors[row.status] }}
                        value={row.status}
                        onChange={(event) =>
                          save(
                            `Changed ${row.code} status`,
                            (draft) =>
                              setShotReviewStatus(
                                draft,
                                row.clip.id,
                                event.target.value === "version"
                                  ? undefined
                                  : (event.target.value as ReviewStatus),
                              ),
                            row.clip.id,
                          )
                        }
                      >
                        {(
                          ["pending", "done", "approved", "complete"] as const
                        ).map((status) => (
                          <option key={status} value={status}>
                            {feedbackStatusLabel(status)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span style={{ color: statusColors[row.status] }}>
                        {feedbackStatusLabel(row.status)}
                      </span>
                    )}
                  </td>
                  <td>
                    {canManage ? (
                      <select
                        aria-label={`Assign shot ${row.code}`}
                        value={row.record.assigneeId || ""}
                        onChange={(event) =>
                          save(
                            `Assigned ${row.code} to ${personName(event.target.value)}`,
                            (draft) =>
                              writeShotWorkflow(draft, row.clip.id, {
                                assigneeId: event.target.value || undefined,
                              }),
                            row.clip.id,
                          )
                        }
                      >
                        <option value="">Unassigned</option>
                        {people.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      row.assigned
                    )}
                  </td>
                  <td>
                    {canManage ? (
                      <input
                        type="date"
                        aria-label={"Upload due for " + row.code}
                        value={row.record.uploadDate ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          save("Updated upload date", (p) =>
                            writeShotWorkflow(p, row.clip.id, {
                              uploadDate: val || undefined,
                            }),
                          );
                        }}
                      />
                    ) : (
                      row.record.uploadDate
                    )}
                  </td>
                  <td>
                    <details className="sf-permissions">
                      <summary>
                        {permissions(row).map(personName).join(", ") ||
                          "Choose people"}
                      </summary>
                      {canManage &&
                        people.map((person) => {
                          const fixed = [
                            row.record.assigneeId,
                            row.record.supervisorId,
                            row.version?.authorId,
                          ].includes(person.id);
                          if (!fixed && person.role !== "Member") return null;
                          return (
                            <label key={person.id}>
                              <input
                                type="checkbox"
                                disabled={fixed}
                                checked={permissions(row).includes(person.id)}
                                onChange={(e) => {
                                  const next = (
                                    row.record.uploaders ?? []
                                  ).filter((id) => id !== person.id);
                                  if (e.target.checked) next.push(person.id);
                                  save(
                                    "Updated upload permission",
                                    (p) =>
                                      writeShotWorkflow(p, row.clip.id, {
                                        uploaders: next,
                                      }),
                                    row.clip.id,
                                  );
                                }}
                              />
                              {person.name}
                            </label>
                          );
                        })}
                    </details>
                  </td>
                  <td>
                    {actor?.role === "Admin" && row.latest ? (
                      <select
                        aria-label={"Uploaded by " + row.code}
                        value={row.latest.authorId || ""}
                        onChange={(e) => {
                          const person = people.find(
                            (x) => x.id === e.target.value,
                          );
                          if (person)
                            save("Updated uploader for " + row.code, (d) => {
                              const v = d.clips
                                .find((c) => c.id === row.clip.id)
                                ?.versions.find((v) => v.id === row.latest?.id);
                              if (v) {
                                v.authorId = person.id;
                                v.author = person.name;
                              }
                            });
                        }}
                      >
                        <option value="" disabled>
                          {row.uploaded || "Uploaded by"}
                        </option>
                        {people.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      row.uploaded || ""
                    )}
                  </td>
                  <td>
                    {canManage ? (
                      <select
                        aria-label={`Supervisor of shot ${row.code}`}
                        value={row.record.supervisorId || ""}
                        onChange={(event) =>
                          save(
                            `Changed ${row.code} supervisor`,
                            (draft) =>
                              writeShotWorkflow(draft, row.clip.id, {
                                supervisorId: event.target.value || undefined,
                              }),
                            row.clip.id,
                          )
                        }
                      >
                        <option value="">Unassigned</option>
                        {supervisors.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      personName(row.record.supervisorId)
                    )}
                  </td>
                  <td>
                    {row.version
                      ? `V${row.clip.versions.findIndex((version) => version.id === row.clip.active) + 1}`
                      : "Gap"}
                  </td>
                  <td>{date(row.latest?.created)}</td>
                  <td>{timecode(row.clip.start)}</td>
                  <td>
                    <button
                      type="button"
                      title={
                        row.notes.map(feedbackLabel).join("\n") ||
                        "Add feedback"
                      }
                      disabled={!row.notes.length && !addFeedback}
                      onClick={() => {
                        if (row.notes.length) toggle(row.clip.id);
                        else {
                          dialog.current?.close();
                          addFeedback?.(row.clip.id);
                        }
                      }}
                    >
                      {row.notes.length
                        ? row.notes.length + " notes"
                        : addFeedback
                          ? "+ Feedback"
                          : ""}
                    </button>
                  </td>
                  <td>
                    {canManage ? (
                      <input
                        key={`${row.clip.id}:notes:${row.record.notes || ""}`}
                        aria-label={`Notes for shot ${row.code}`}
                        className="sf-shot-cell-input"
                        defaultValue={row.record.notes || ""}
                        placeholder="Add a note"
                        onBlur={(event) => {
                          if (event.target.value !== (row.record.notes || ""))
                            save(
                              `Updated ${row.code} notes`,
                              (draft) =>
                                writeShotWorkflow(draft, row.clip.id, {
                                  notes: event.target.value,
                                }),
                              row.clip.id,
                            );
                        }}
                      />
                    ) : (
                      row.record.notes || ""
                    )}
                  </td>
                  {sheet.columns.map((column) => (
                    <td key={column.id}>
                      {canManage ? (
                        <input
                          key={`${row.clip.id}:${column.id}:${sheet.cells[shotKey(row.clip)]?.[column.id] || ""}`}
                          className="sf-shot-cell-input"
                          aria-label={`${column.label} for shot ${row.code}`}
                          defaultValue={
                            sheet.cells[shotKey(row.clip)]?.[column.id] || ""
                          }
                          onBlur={(event) => {
                            if (
                              event.target.value !==
                              (sheet.cells[shotKey(row.clip)]?.[column.id] ||
                                "")
                            )
                              save(
                                `Updated ${row.code} ${column.label}`,
                                (draft) =>
                                  writeShotCell(
                                    draft,
                                    row.clip.id,
                                    column.id,
                                    event.target.value,
                                  ),
                                row.clip.id,
                              );
                          }}
                        />
                      ) : (
                        sheet.cells[shotKey(row.clip)]?.[column.id] || ""
                      )}
                    </td>
                  ))}
                </tr>
                {row.notes.length > 0 && expanded.includes(row.clip.id) && (
                  <tr className="sf-shot-notes-row">
                    <td
                      colSpan={13 + (canManage ? 1 : 0) + sheet.columns.length}
                    >
                      <div className="sf-shot-notes-head">
                        <strong>{row.code}</strong>
                        <select
                          aria-label={`Feedback versions for ${row.code}`}
                          value={selectedScope}
                          onChange={(event) =>
                            setScope((value) => ({
                              ...value,
                              [row.clip.id]: event.target.value,
                            }))
                          }
                        >
                          <option value="all">All feedback</option>
                          <option value="active">Current version</option>
                          {[...row.clip.versions].reverse().map((version) => (
                            <option key={version.id} value={version.id}>
                              V{row.clip.versions.indexOf(version) + 1} ·{" "}
                              {stageLabel(version.stage, project)}
                            </option>
                          ))}
                        </select>
                        {addFeedback && (
                          <button
                            type="button"
                            onClick={() => {
                              addFeedback(row.clip.id);
                              dialog.current?.close();
                            }}
                          >
                            Add feedback
                          </button>
                        )}
                      </div>
                      {notes.length ? (
                        <ul className="sf-shot-note-list">
                          {notes.map((note) => (
                            <li key={note.id}>
                              <button
                                type="button"
                                className="sf-shot-note-link"
                                title={`${feedbackLabel(note)}\n${note.author} · ${date(note.created)} · ${feedbackStatusLabel(note.status)}`}
                                onClick={() => {
                                  onFeedback?.(note.id);
                                  dialog.current?.close();
                                }}
                              >
                                <span className="sf-note-bullet">
                                  {note.status === "complete" ? (
                                    <Star fill="currentColor" color="#9ab522" />
                                  ) : note.status === "approved" ? (
                                    <ThumbsUp color="#15804a" />
                                  ) : note.status === "done" ? (
                                    <Check strokeWidth={3} color="#2272ce" />
                                  ) : (
                                    <Circle color="#ea8a21" />
                                  )}
                                  {feedbackLabel(note)}
                                </span>
                                <small>
                                  {note.author} · {shortDate(note.created)} ·{" "}
                                  <span
                                    style={{
                                      color:
                                        note.status === "draft"
                                          ? undefined
                                          : statusColors[note.status],
                                    }}
                                  >
                                    {feedbackStatusLabel(note.status)}
                                  </span>
                                  {note.department
                                    ? ` · ${note.department}`
                                    : ""}
                                </small>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!shown.length && <p>No shots match this view.</p>}
    </div>
  );
  const finishedShots = shown.filter(row=>row.status==="complete").length
  const modeTabs=()=> <nav className="dsLists">
    {["Shots","Feedback","Tasks"].map(m=><button aria-pressed={sheetMode===m} onClick={()=>mode(m)} key={m}>{m}</button>)}
    <span style={{marginInline:8,borderLeft:"1px solid #8892a5",height:22}}/><button aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>All {sheetMode.toLowerCase()}</button>
    <button aria-pressed={filter==="mine"} onClick={()=>setFilter("mine")}>Assigned to me</button>
    {sheetMode==="Shots"&&<strong style={{fontSize:14,marginInline:6}}>{finishedShots} of {shown.length} complete · {shown.length?Math.round(finishedShots/shown.length*100):0}%</strong>}
    <label>Row <input type="range" aria-label="Row height" min={32} max={132} value={height} onChange={e=>setHeight(+e.target.value)}/></label>
  </nav>
  const ledger=()=>{
   const task=sheetMode==='Tasks',mine=filter==='mine'
   const list=task?parent.qStudio.jobs().filter(t=>!mine||t.owner===actor?.id):rows.flatMap(row=>row.notes.filter(n=>!mine||n.assigneeId===actor?.id||!n.assigneeId&&row.record.assigneeId===actor?.id).map(n=>({id:n.id,title:feedbackLabel(n),stage:row.stage,owner:personName(n.assigneeId||row.record.assigneeId),status:feedbackStatusLabel(n.status),done:n.status==='complete',shot:row.code,media:row.clip.versions.find(v=>v.id===n.versionId)?.filename,level:n.difficulty,by:n.author,at:n.sourceTime})))
   const filtered=list.filter(t=>Object.values(t).join(' ').toLowerCase().includes(search.toLowerCase()))
   const done=filtered.filter(t=>t.done).length
   const names=task?['Task','Shot','Stage','Status','Owner','Progress','Due']:['Feedback','Shot','Level','Status','Owner','Author','Media','Time']
   return <><small style={{fontSize:15,fontWeight:650}}>{done} of {filtered.length} complete · {filtered.length?Math.round(done/filtered.length*100):0}%</small>
    <div className="sf-shot-table-scroll dsLedger"><table><thead><tr>{names.map(n=><th key={n}><div>{n}</div></th>)}</tr></thead>
    <tbody>{filtered.map(t=><tr key={t.id} style={{height}}><td><button onClick={()=>{dialog.current?.close();if(task)parent.qStudio.showJob(t.id);else onFeedback?.(t.id)}}>{t.title}</button></td><td>{t.shot}</td><td>{task?t.stage:t.level?'L'+t.level:'·'}</td><td>{t.status}</td><td>{t.owner}</td>{task?<><td>{t.progress}%</td><td>{t.due}</td></>:<><td>{t.by}</td><td>{t.media}</td><td>{t.at.toFixed(2)} s</td></>}</tr>)}</tbody></table></div></>
  }
  return (
    <section className="sf-shot-list sf-shot-sheet" style={{"--ds-row":height+"px"} as React.CSSProperties}>
      <header>
        <strong>
          Lists · <small>{rows.length}</small>
        </strong>
        <button
          type="button"
          title="Download for Excel"
          aria-label="Download shot list CSV"
          onClick={exportCsv}
        >
          <Download size={16} />
        </button>
        <button
          type="button"
          title="Expand shot list"
          aria-label="Expand shot list"
          onClick={() => dialog.current?.showModal()}
        >
          <Maximize2 size={16} />
        </button>
      </header>
      <label className="sf-shot-search">
        <Search size={15} />
        <input
          placeholder="Find shot, person, or note"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {modeTabs()}{sheetMode==="Shots"&&toolbar()}
      {columnForm()}
      {access()}
      {error && <p role="alert">{error}</p>}
      {sheetMode==="Shots"?table():ledger()}
      <dialog className="sf-studio-dialog sf-shot-list-dialog" ref={dialog}>
        <header>
          <h2>{sheetMode}</h2>
          <button type="button" onClick={exportCsv}>
            <Download size={16} />
            Export CSV
          </button>
          <button
            type="button"
            aria-label="Close shot list"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </header>
        {modeTabs()}{sheetMode==="Shots"&&toolbar()}
        {columnForm()}
        {access()}
        {error && <p role="alert">{error}</p>}
        {sheetMode==="Shots"?table():ledger()}
      </dialog>
    </section>
  );
}
