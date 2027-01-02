import { errorText, serverApi } from "@khp/platform/server-api";
import { Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, Clock3, Eye, Filter, MessageSquare, RotateCcw, SlidersHorizontal, Upload, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { type Activity, type Project, currentVersion } from "../project/types";
import { allProjectClips, allProjectFeedback, personColor, personInitials, shotCode } from "../project/workflow";
import "./updates.css";

type Category = "Created" | "Uploaded" | "Deleted" | "Edited" | "Reordered" | "Feedback" | "Delivered" | "Approved" | "Complete" | "Reopened";
function category(tag: string, message: string): Category {
  if (/revert|reopen/i.test(tag)) return "Reopened";
  if (/complet/i.test(tag)) return "Complete";
  if (/approv/i.test(tag)) return "Approved";
  if (/done|resolved|deliver|submit/i.test(tag)) return "Delivered";
  if (/delete|remov/i.test(tag)) return "Deleted";
  if (/feedback|repl|draw|comment/i.test(tag)) return "Feedback";
  if (/upload|import/i.test(tag)) return "Uploaded";
  if (/creat|add layer/i.test(tag) || (tag === "Layer" && /^added/i.test(message))) return "Created";
  if (/propagat|magnet|snap|rearrang|move clip/i.test(tag)) return "Reordered";
  return "Edited";
}
const verbs: Record<Category, string> = { Created: "created", Uploaded: "uploaded", Deleted: "deleted", Edited: "updated", Reordered: "reordered", Feedback: "left feedback", Delivered: "delivered", Approved: "approved", Complete: "completed", Reopened: "reopened" };
const authorKey = (item: Activity) => item.authorId ? `id:${item.authorId}` : `name:${item.author}`;
const reviewCategories = new Set<Category>(["Delivered", "Approved", "Complete", "Reopened"]);
function ageGroup(created: number, now: number) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  if (created >= day.getTime()) return "Today";
  day.setDate(day.getDate() - 1);
  if (created >= day.getTime()) return "Yesterday";
  day.setDate(day.getDate() - 4);
  return created >= day.getTime() ? "Recent · 5 days" : "Earlier";
}

export type UpdatesProps = {
  items: Activity[];
  author: string;
  actorId: string;
  open: (activity: Activity) => void;
  historyUrl?: string;
  project?: Project;
  canApprove?: boolean;
  onApproveClip?: (id: string) => void;
  onHighlight?: (id: string) => void;
  projectId?: string;
};

export default function Updates({ items: latest, author, actorId, open, historyUrl, project, canApprove = false, onApproveClip, onHighlight, projectId }: UpdatesProps) {
  const [mine, setMine] = useState(true);
  const [unseenOnly, setUnseenOnly] = useState(false);
  const [kind, setKind] = useState("all");
  const [who, setWho] = useState("");
  const [period, setPeriod] = useState("0");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [older, setOlder] = useState<Activity[]>([]);
  const native = process.env.KHP_AUTH && parent.qStudio.family==="flow" && !parent.qStudio.storyMode;
  const [pageCursor, setPageCursor] = useState<string>();
  const [reading, setReading] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const [lastVisit, setLastVisit] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  const visitRecord = useRef<{ key: string; cutoff: number } | null>(null);
  const filterId = useId();
  const visitKey = `sceneflow:last-activity-visit:${projectId ?? historyUrl ?? "current"}:${actorId}`;
  useEffect(() => {
    const remember = () => { try { localStorage.setItem(visitKey, String(Date.now())); } catch { /* Browser storage can be unavailable. */ } };
    if (visitRecord.current?.key !== visitKey) {
      let cutoff = 0;
      try {
        const previous = Number(localStorage.getItem(visitKey) || 0);
        if (Number.isFinite(previous)) cutoff = previous;
      } catch { /* The current visit can still be tracked in memory. */ }
      visitRecord.current = { key: visitKey, cutoff };
    }
    setLastVisit(visitRecord.current.cutoff);
    remember();
    window.addEventListener("pagehide", remember);
    return () => { remember(); window.removeEventListener("pagehide", remember); };
  }, [visitKey]);
  useEffect(() => {
    request.current?.abort();
    setOlder([]); setComplete(false); setReading(false); setError(""); setPage(0);
    return () => request.current?.abort();
  }, [historyUrl, projectId]);
  useEffect(() => {
    if (!native) return;
    const host=parent.qStudio;
    let sequence=-1;
    const refresh=()=>{
      const next=host.snapshot().sequence;
      if (next===sequence) return;
      sequence=next;
      request.current?.abort();
      const controller=new AbortController();
      request.current=controller;
      setReading(true);
      setPageCursor(undefined);
      host.activityPage(undefined,controller.signal).then(result=>{
        if (controller.signal.aborted) return;
        setOlder(result.rows);
        setPageCursor(result.next);
        setError("");
      }).catch(()=>{
        if (!controller.signal.aborted) {
          setOlder([]);
          setError("Could not load activity. Reopen this panel to retry.");
        }
      }).finally(()=>{if (!controller.signal.aborted) setReading(false)});
    };
    refresh();
    window.addEventListener("khp:document",refresh);
    return ()=>{window.removeEventListener("khp:document",refresh);request.current?.abort()};
  },[native,projectId]);
  const items = useMemo(() => [...new Map((native ? older : [...older, ...latest]).map((item) => [item.id, item])).values()]
    .sort((a, b) => b.created - a.created || (b.revision ?? 0) - (a.revision ?? 0)), [older, latest, native]);
  const revisions = items.flatMap((item) => item.revision === undefined ? [] : [item.revision]);
  const cursor = revisions.length ? Math.min(...revisions) : undefined;
  const canLoad = native ? !!pageCursor : !!historyUrl && cursor !== undefined && !complete && latest.length >= 200;
  async function loadOlder() {
    if (!canLoad || reading || (!native && !historyUrl)) return;
    const controller = new AbortController(); request.current = controller;
    setReading(true);
    try {
      if (native) {
        const result=await parent.qStudio.activityPage(pageCursor,controller.signal);
        if (!controller.signal.aborted) {
          setOlder(previous=>[...previous,...result.rows]);
          setPageCursor(result.next);
          setError("");
        }
        return;
      }
      if (!historyUrl) return;
      const entries = await serverApi.request<Activity[]>(`${historyUrl}${historyUrl.includes("?") ? "&" : "?"}before=${cursor}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setOlder((previous) => [...previous, ...entries]);
      setComplete(entries.length < 200); setError("");
    } catch (cause) { if (!controller.signal.aborted) setError(errorText(cause)); }
    finally { if (!controller.signal.aborted) setReading(false); }
  }
  const unseen = (item: Activity) => lastVisit !== null && item.created > lastVisit;
  const unseenCount = items.filter(unseen).length;
  function markSeen() {
    const now = Date.now(); setLastVisit(now);
    visitRecord.current = { key: visitKey, cutoff: now };
    try { localStorage.setItem(visitKey, String(now)); } catch { /* Keep the current view usable. */ }
  }
  const people = [...new Map(items.map((item) => [authorKey(item), item.author]))].sort(([, a], [, b]) => a.localeCompare(b));
  const hasFilters = mine || unseenOnly || kind !== "all" || !!who || period !== "0";
  const filtered = items.filter((item) => {
    const group = category(item.action, item.message);
    return (!mine || (item.authorId ? item.authorId === (native ? parent.qStudio.actorId : actorId) : !historyUrl && item.author === author)) &&
      (!unseenOnly || unseen(item)) && (!who || authorKey(item) === who) &&
      (!Number(period) || Date.now() - item.created <= Number(period) * 86400000) &&
      (kind === "all" || (kind === "uploads" && group === "Uploaded") || (kind === "feedback" && group === "Feedback") || (kind === "reviews" && reviewCategories.has(group)) || (kind === "edits" && !reviewCategories.has(group) && group !== "Uploaded" && group !== "Feedback"));
  });
  const pageSize = 15;
  const pages = Math.ceil(filtered.length / pageSize);
  const current = Math.min(page, Math.max(0, pages - 1));
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const groups = new Map<string, Activity[]>();
  for (const item of visible) {
    const label = ageGroup(item.created, Date.now());
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }
  const clips = new Map(project ? allProjectClips(project).map((clip) => [clip.id, clip]) : []);
  const feedback = new Map(project ? allProjectFeedback(project).map((entry) => [entry.id, entry]) : []);
  const firstClipUpdate = new Map<string, string>();
  for (const item of filtered) if (item.clipId && !firstClipUpdate.has(item.clipId)) firstClipUpdate.set(item.clipId, item.id);
  function clearFilters() { setMine(false); setUnseenOnly(false); setKind("all"); setWho(""); setPeriod("0"); setPage(0); }
  const now=new Date(),first=new Date(now.getFullYear(),now.getMonth(),1).getTime();
  const monthVersions=[...new Map((project?.clips??[]).flatMap(c=>c.versions).filter(v=>v.created>=first&&(!mine||v.authorId===actorId)).map(v=>[v.id,v])).values()];
  const totals=new Map<string,number>();
  for(const v of monthVersions)totals.set(v.stage,(totals.get(v.stage)??0)+v.duration);
  return <aside className="sf-updates sfu-panel" aria-label="Activity log">
    <header className="sfu-header"><div><h2>Activity</h2><span>{items.length}</span></div><button type="button" aria-label="Activity filters" title="Filter activity" aria-expanded={expanded} aria-controls={filterId} onClick={() => setExpanded(!expanded)}><SlidersHorizontal size={16} /></button></header>
    <details className="sf-dash"><summary>Dashboard · {now.toLocaleDateString("en",{month:"long"})}</summary>
      <p>{mine?"My":"Team"} uploads on this timeline · {monthVersions.length} versions · {(monthVersions.reduce((n,v)=>n+v.duration,0)/60).toFixed(2)} min</p>
      {[...totals].map(([key,seconds])=><div key={key}>{key==="Polished"?"Polish":key} · {(seconds/60).toFixed(2)} min<div style={{height:6,background:"#5289c8",width:seconds/Math.max(...totals.values(),1)*100+"%",borderRadius:4}}/></div>)}
      <p>{monthVersions.filter(v=>v.reviewStatus==="complete").length} complete · {project?.feedback.filter(f=>f.status==="pending"&&f.reverted&&(!mine||f.assigneeId===actorId)).length} returned notes</p>
    </details>
    <div className="sfu-quick-filters">
      <button type="button" aria-pressed={unseenOnly} onClick={() => { setUnseenOnly(!unseenOnly); setPage(0); }}><span className="sfu-filter-dot" />Unseen{unseenCount > 0 && <b>{unseenCount}</b>}</button>
      <button type="button" aria-pressed={mine} onClick={() => { setMine(!mine); setPage(0); }}>{mine?'My activity':'Studio activity'}</button>
      {unseenCount > 0 && <button type="button" className="sfu-mark-seen" title="Mark all activity as seen" aria-label="Mark all activity as seen" onClick={markSeen}><CheckCheck size={15} /></button>}
    </div>
    <div className="sfu-kind-filters" aria-label="Activity type">
      {([ ["all", "All"], ["uploads", "Uploads"], ["feedback", "Notes"], ["reviews", "Reviews"], ["edits", "Edits"] ] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => { setKind(value); setPage(0); }}>{label}</button>)}
    </div>
    <div id={filterId} className="sfu-extra-filters" hidden={!expanded}>
      <label>By person<select value={who} onChange={(event) => { setWho(event.target.value); setPage(0); }}><option value="">Anyone</option>{people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Time<select value={period} onChange={(event) => { setPeriod(event.target.value); setPage(0); }}><option value="0">Any time</option><option value="1">Last 24 hours</option><option value="5">Last 5 days</option><option value="30">Last 30 days</option></select></label>
      {hasFilters && <button type="button" onClick={clearFilters}><X size={12} />Clear filters</button>}
    </div>
    <div className="sfu-scroll">
      {[...groups].map(([label, entries]) => <section className="sfu-date-group" key={label} aria-label={label}>
        <h3>{label}<span>{entries.length}</span></h3>
        {entries.map((item) => {
          const group = category(item.action, item.message);
          const clip = item.clipId ? clips.get(item.clipId) : undefined;
          const active = clip && currentVersion(clip);
          const related = item.feedbackId ? feedback.get(item.feedbackId) : undefined;
          const versionNumber = item.message.match(/(?:\bversion\s*|\bv)(\d+)\b/i)?.[1];
          const exactVersion = clip?.versions.find((version) => version.id === related?.versionId) ?? (versionNumber ? clip?.versions[Number(versionNumber) - 1] : undefined);
          const version = exactVersion ?? active;
          const versionLabel = clip && version ? `${exactVersion ? "" : "Current "}v${clip.versions.indexOf(version) + 1}` : "";
          const code = clip && shotCode(clip.name);
          const eligible = canApprove && onApproveClip && clip && active?.reviewStatus === "done" && firstClipUpdate.get(clip.id) === item.id && (!exactVersion || exactVersion.id === active.id);
          const date = new Date(item.created);
          const validDate = Number.isFinite(date.getTime());
          return <article key={item.id} className="sfu-entry" data-unseen={unseen(item) || undefined}>
            <button type="button" className="sfu-entry-main" onClick={() => open(item)} disabled={!item.clipId && !item.feedbackId}>
              <span className="sfu-avatar" style={{ backgroundColor: personColor(item.authorId || item.author) }}>{personInitials(item.author)}</span>
              <span className="sfu-entry-copy">
                <span className="sfu-entry-head"><strong>{item.author}</strong><time dateTime={validDate ? date.toISOString() : undefined}>{validDate ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : ""}</time></span>
                <span className="sfu-entry-verb">{verbs[group]}{code && <> <b>{code.shot ? `Scene ${code.scene} - ${code.shot}` : code.label}</b></>}</span>
                <span className="sfu-entry-message">{item.message.replace(/\b0*(\d+)_0*(\d+)\b/g, "$1 - $2")}</span>
                <span className="sfu-entry-tags"><span data-kind={group}>{group === "Uploaded" ? <Upload size={10} /> : group === "Feedback" ? <MessageSquare size={10} /> : group === "Reopened" ? <RotateCcw size={10} /> : <Clock3 size={10} />}{group}</span>{versionLabel && <span>{versionLabel}</span>}</span>
              </span>
              {unseen(item) && <span className="sfu-unseen-dot" aria-label="New since your last visit" />}
            </button>
            {(eligible || (clip && onHighlight)) && <div className="sfu-entry-actions">
              {eligible && <button type="button" className="sfu-approve" onClick={() => onApproveClip?.(clip.id)}><Check size={12} />Approve v{clip.versions.indexOf(active) + 1}</button>}
            </div>}
          </article>;
        })}
      </section>)}
      {!filtered.length && <div className="sfu-empty"><Filter size={24} /><strong>{items.length ? "No matching activity" : "No activity yet"}</strong><p>{items.length ? "Try another filter." : "Uploads, edits and feedback appear here."}</p>{hasFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>}
      {canLoad && <button className="sfu-load" type="button" disabled={reading} onClick={loadOlder}>{reading ? "Loading…" : "Load older activity"}<ChevronDown size={13} /></button>}
      {error && <p className="sfu-error" role="alert">{error}</p>}
    </div>
    {pages > 1 && <footer className="sfu-pagination"><span>{current * pageSize + 1}–{Math.min(filtered.length, (current + 1) * pageSize)} of {filtered.length}</span><button type="button" aria-label="Previous activity" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={15} /></button><button type="button" aria-label="Next activity" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}><ChevronRight size={15} /></button></footer>}
  </aside>;
}
