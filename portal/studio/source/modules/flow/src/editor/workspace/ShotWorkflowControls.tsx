import {resizeShot} from "../media/mediaPlan";
import type { Edit, Project, ReviewStatus } from "../project/types";
import { currentVersion } from "../project/types";
import { feedbackStatusLabel } from "../project/workflow";
import {
  canManageShots,
  readShotWorkflow,
  setShotReviewStatus,
  shotKey,
  shotReviewStatus,
  writeShotWorkflow,
  type ShotActor,
} from "../project/shotWorkflow";
import "./shotList.css";

export default function ShotWorkflowControls({
  project,
  clipId,
  actor,
  directory,
  edit,
}: {
  project: Project;
  clipId?: string;
  actor: ShotActor;
  directory: readonly { id: string; name: string; role?: string }[];
  edit: Edit;
}) {
  const selected = project.clips.find((clip) => clip.id === clipId);
  if (!selected) return null;
  const clip =
    project.clips.find((entry) => entry.id === shotKey(selected)) ?? selected;
  const record = readShotWorkflow(project, clip);
  const version = currentVersion(clip);
  const inherited =
    version?.reviewStatus ??
    (version?.stage === "Complete" ? "complete" : "pending");
  const status = shotReviewStatus(project, clip);
  const canManage = canManageShots(actor);
  const latest = [...clip.versions].sort((a, b) => b.created - a.created)[0];
  const personName = (id?: string) =>
    directory.find((person) => person.id === id)?.name || "Unassigned";
  const save = (message: string, change: (draft: Project) => void) =>
    edit("Shot information updated", message, change, false, clip.id);
  return (
    <section
      className="sf-shot-workflow-controls"
      aria-label="Shot ownership and progress"
    >
      {version?.timingPending&&canManage&&<div style={{padding:9,background:"#fff2c9",color:"#634a16"}}>Timing decision · {clip.length.toFixed(2)}s → {version.duration.toFixed(2)}s
        {(["ripple",...(version.duration>clip.length?["overwrite","trim"]:["gap"])] as ("ripple"|"trim"|"overwrite"|"gap")[]).map(mode=><button type="button" key={mode} onClick={()=>save("Resolved duration for "+clip.name,d=>{
          const c=d.clips.find(x=>x.id===clip.id)!,v=currentVersion(c)!;
          resizeShot(d,c,v,mode,personName(actor.id));delete v.timingPending;
        })}>{mode}</button>)}</div>}
      <h3>Shot progress</h3>
      <label>
        State
        {canManage ? (
          <select
            aria-label="Shot state"
            value={
              record.status && record.statusVersionId === clip.active
                ? record.status
                : "version"
            }
            onChange={(event) =>
              save(`Updated ${clip.name} state`, (draft) =>
                setShotReviewStatus(
                  draft,
                  clip.id,
                  event.target.value === "version"
                    ? undefined
                    : (event.target.value as ReviewStatus),
                ),
              )
            }
          >
            <option value="version">
              {feedbackStatusLabel(inherited)} · follows version
            </option>
            {(["pending", "done", "approved", "complete"] as const).map(
              (value) => (
                <option key={value} value={value}>
                  {feedbackStatusLabel(value)}
                </option>
              ),
            )}
          </select>
        ) : (
          <span>{feedbackStatusLabel(status)}</span>
        )}
      </label>
      <label>
        Assigned to
        {canManage ? (
          <select
            aria-label="Shot assignee"
            value={record.assigneeId || ""}
            onChange={(event) =>
              save(`Assigned ${clip.name}`, (draft) =>
                writeShotWorkflow(draft, clip.id, {
                  assigneeId: event.target.value || undefined,
                }),
              )
            }
          >
            <option value="">Unassigned</option>
            {directory.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        ) : (
          <span>{personName(record.assigneeId)}</span>
        )}
      </label>
      <label>
        Supervisor
        {canManage ? (
          <select
            aria-label="Shot supervisor"
            value={record.supervisorId || ""}
            onChange={(event) =>
              save(`Updated ${clip.name} supervisor`, (draft) =>
                writeShotWorkflow(draft, clip.id, {
                  supervisorId: event.target.value || undefined,
                }),
              )
            }
          >
            <option value="">Unassigned</option>
            {directory
              .filter(
                (person) =>
                  person.role === "Admin" || person.role === "Executive",
              )
              .map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
          </select>
        ) : (
          <span>{personName(record.supervisorId)}</span>
        )}
      </label>
      <label>
        Uploaded by
        <span>
          {latest?.authorId
            ? personName(latest.authorId)
            : latest?.author || "No upload yet"}
        </span>
      </label>
      {record.status && record.statusVersionId === clip.active && (
        <small>
          State set for this shot. A new upload resumes the version’s review
          state.
        </small>
      )}
    </section>
  );
}
