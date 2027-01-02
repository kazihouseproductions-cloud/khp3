import { ProjectLocation } from "./project-navigation";
import {
  Search,
  ChevronRight,
  CheckSquare,
  MessageSquare,
  Files,
  CheckCheck,
  Clock3,
  Eye,
  AtSign,
  BadgeCheck,
  ArrowDownRight,
  MessageCircle,
  File,
  BookOpen, PencilRuler,
  Clapperboard,
} from "lucide-react";
import {
  use,
  Btn,
  Avatar,
  Empty,
  name,
  since,
  pick,
  descendants,
  Heading,
  Select,
  useViewSetting,
  dates,
  matches,
  plural,
  MemberLink,
} from "./shared";
import {
  alertSection,
  notificationHistory,
  filterNotifications,
} from "./updates.mjs";
import { day } from "./business-date.mjs";
import "./project-pages.css";
import { alertsFor } from "./qboard-model.mjs";
import { WorkspaceAlerts } from "./qboard-flow";

const sections = {
  Files,
  Tasks: CheckSquare,
  Thread: MessageSquare,
  Cutroom: BookOpen,
  SceneFlow: Clapperboard,
  Canvas: PencilRuler,
};
function locationOf(d, r) {
  const project = pick(d.projects, r.project);
  if (project)
    return [project.path, alertSection(r), r.context]
      .filter(Boolean)
      .join("  /  ");
  if (r.request) return "Reports & requests";
  if (r.project?.startsWith("dm:")) return "Direct message";
  if (r.project?.startsWith("team:"))
    return (
      "Divisions / " +
      (pick(d.teams, r.project.slice(5))?.name || "Team thread")
    );
  return r.context || "Updates";
}
function notices(feed, d, p, direct) {
  const ids = direct ? [p.id] : [p.id, ...descendants(d, p.id)];
  return feed.filter((r) => ids.includes(r.project));
}
export function ProjectPages({ project: p, tabs = false }) {
  const { feed, go, tab, d } = use();
  const items = feed.filter((r) => r.project === p.id);
  return (
    <div
      className={tabs ? "tabs projectTabs" : "projectPages"}
      aria-label={p.name + " pages"}
    >
      {(tabs
        ? [
            "Overview",
            ...Object.keys(sections),
            "Directory",
            "Production",
            "People",
          ]
        : Object.keys(sections)
      ).map((section) => {
        const Icon = sections[section];
        const alerts = items.filter((r) => alertSection(r) === section);
        const unread = alerts.filter((r) => !d.read.includes(r.id)).length;
        const label =
          section +
          " in " +
          p.name +
          (alerts.length ? ", " + plural(alerts.length, "alert") : "");
        const tip = alerts.length
          ? alerts.map((r) => r.kind + " · " + r.text).join("\n")
          : label;
        return (
          <button
            key={section}
            data-page={section}
            className={
              (tabs && tab === section ? "active " : "") +
              (alerts.length ? "pageAlert" : "")
            }
            title={tip}
            aria-label={label}
            onClick={() =>
              ["Cutroom","SceneFlow","Canvas"].includes(section)
                ? go(section, "p:" + p.id)
                : go("Projects", p.id, section)
            }
          >
            {!tabs && <Icon size={15} />}
            <span>{section}</span>
            {!!alerts.length && (
              <b className={unread ? "" : "seen"}>{alerts.length}</b>
            )}
          </button>
        );
      })}
    </div>
  );
}

const types = [
  "Revision",
  "Overdue",
  "Extension",
  "Review",
  "Mention",
  "Due today",
  "Assigned work",
  "Approved",
  "Revision uploaded",
  "New file",
];
const labels = {
  "Assigned work": "Assigned",
  "Revision uploaded": "New version",
};
const icons = {
  Review: Eye,
  Mention: AtSign,
  Approved: BadgeCheck,
  "Assigned work": CheckSquare,
  "New file": File,
  "Revision uploaded": File,
};
export function Notices({ project: p, direct = false }) {
  const { feed, d, open } = use();
  const items = notices(feed, d, p, direct);
  if (!items.length)
    return (
      <span className="quiet" aria-label="No updates">
        —
      </span>
    );
  const type = types.find((k) => items.some((r) => r.kind === k));
  const first = items.find((r) => r.kind === type) || items[0];
  const child = p.id !== first.project;
  const Icon = child
    ? ArrowDownRight
    : icons[type] || (type ? Clock3 : MessageCircle);
  const count = items.filter((x) => !d.read.includes(x.id)).length;
  const label = child
    ? pick(d.projects, first.project)?.name
    : labels[type] || type || count + " unread";
  const more = items.length - 1;
  const summary = items
    .map((r) => [locationOf(d, r), r.kind, r.text].join(" · "))
    .join("\n");
  return (
    <button
      className={
        "indicator pageNotice " +
        (child
          ? "inChild"
          : type === "Review" || type === "Mention"
            ? "review"
            : type
              ? "due"
              : "") +
        (count ? "" : " seen")
      }
      title={summary}
      aria-label={
        p.name +
        " updates, " +
        locationOf(d, first) +
        " · " +
        first.kind +
        (more ? ", " + more + " more" : "")
      }
      onClick={() => open("Notifications", { project: p.id, direct })}
    >
      <Icon size={13} />
      <span>{label}</span>
      {!!more && (type || child) && " +" + more}
    </button>
  );
}

export function NotificationItem({ r, full = false }) {
  const { d, go, open, send, busy } = use();
  const unread = !r.earlier && !d.read.includes(r.id);
  const who = r.by && name(r.by);
  const timeLabel = r.at ? since(r.at) : "";
  const location = locationOf(d, r);
  const project = pick(d.projects, r.project);
  const Icon =
    icons[r.kind] ||
    (r.post ? MessageCircle : r.task ? CheckSquare : BadgeCheck);
  function visit() {
    if (unread) send({ op: "read", ids: [r.id] });
    if (process.env.KHP_AUTH && r.post && r.project && !d.posts.some(p=>p.id===r.post)) go("Messages",r.project,r.post);
    else if (r.post) open("Replies", { post: r.post });
    else if (r.file) open("File details", { file: r.file, v: r.version });
    else if (r.task)
      open("Task details", { task: r.task, anchor: r.comment || r.anchor });
    else if (r.request) go("Reports", r.request);
  }
  return (
    <div
      className={
        "item alert locationRow" +
        (full ? " inboxItem" : "") +
        (unread ? " isUnread" : "")
      }
    >
      {who ? (
        <Avatar link u={r.by} s={full ? 30 : 25} />
      ) : (
        <Icon size={full ? 24 : 20} />
      )}
      <span className="noticeText">
        <small className="alertPath">
          {project ? (
            <>
              <ProjectLocation project={project.id} />
              {location.slice(project.path.length)}
            </>
          ) : (
            location
          )}
        </small>
        <button
          className="recordLink"
          onClick={visit}
          aria-label={[
            unread ? "Unread" : "Read",
            r.kind,
            r.text,
            location,
            who,
            timeLabel,
            r.action && "Needs action",
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <strong>{r.kind}</strong> · {r.text}
        </button>
        <small>
          {who && <><MemberLink u={r.by} /> · </>}
          {[
            timeLabel,
            r.earlier ? "Earlier update" : r.action && "Needs action",
            r.version && "v" + r.version,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      {unread && <i aria-hidden="true" className="dot" />}
      {process.env.KHP_AUTH && full && !r.earlier && <Btn disabled={busy} onClick={()=>send({op:"dismissNotification",id:r.id},"Notification dismissed")}>Dismiss</Btn>}
      {full && <ChevronRight className="inboxArrow" size={16} />}
    </div>
  );
}

export function Alerts() {
  const { d, modal, send, feed, busy, desk, now } = use();
  const p = pick(d.projects, modal.project);
  const rows = p ? notices(feed, d, p, modal.direct) : feed;
  const alerts = modal.direct
    ? []
    : alertsFor(d, desk.local, now).filter((a) => !p || a.project === p.id);
  const unread = rows.filter((r) => !d.read.includes(r.id));
  return (
    <>
      <WorkspaceAlerts rows={alerts} />
      <div className="between alertTools">
        <strong>
          {p?.name || "Updates"} · {unread.length} unread
        </strong>
        <Btn
          icon={CheckCheck}
          disabled={busy || !unread.length}
          onClick={() => send({ op: "read", ids: unread.map((x) => x.id) })}
        >
          {alerts.length ? "Mark Portal updates read" : "Mark all read"}
        </Btn>
      </div>
      {rows.map((r) => (
        <NotificationItem key={r.id} r={r} />
      ))}
      {!rows.length && !alerts.length && <Empty>You’re caught up.</Empty>}
    </>
  );
}

export function Notifications() {
  const { d, send, busy, desk, now, feed } = use();
  const [tab, setTab] = useViewSetting("inboxTab", "All");
  const [source, setSource] = useViewSetting("inboxSource", "");
  const [q, setQuery] = useViewSetting("inboxSearch", "");
  const read = new Set(d.read);
  const all = process.env.KHP_AUTH ? feed : notificationHistory(d);
  const found = all.filter((r) =>
    matches(
      [r.text, r.kind, locationOf(d, r), r.by && name(r.by)]
        .filter(Boolean)
        .join(" "),
      q,
    ),
  );
  const visible = filterNotifications(found, read, tab, source);
  const unread = visible.filter((r) => !r.earlier && !read.has(r.id));
  const [limit, more] = useViewSetting("inboxLimit", 50);
  const today = day();
  const yesterday = day(Date.now() - 86400000);
  const groups = new Map();
  for (const r of visible.slice(0, limit)) {
    const date = r.at && day(r.at);
    const heading =
      date === today
        ? "Today"
        : date === yesterday
          ? "Yesterday"
          : date
            ? dates(r.at, {
                weekday: "long",
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "Other updates";
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading).push(r);
  }
  const filtered = !!(source || q.trim());
  const alerts = alertsFor(d, desk.local, now).filter(
    (a) =>
      matches([a.title, a.kind].join(" "), q) &&
      (!source || source === (a.post ? "Messages" : "Tasks")),
  );
  const inTab = (label) =>
    label === "Needs action" ? alerts.filter((a) => !a.post) : alerts;
  function clear() {
    setSource("");
    setQuery("");
    setTab("All");
  }
  return (
    <div className="inbox">
      <Heading
        actions={
          <Btn
            icon={CheckCheck}
            disabled={!unread.length || busy}
            onClick={() =>
              send(
                { op: "read", ids: unread.map((r) => r.id) },
                "Marked as read",
              )
            }
          >
            {filtered || tab === "Needs action"
              ? "Mark results read"
              : alerts.length
                ? "Mark Portal updates read"
                : "Mark all read"}
          </Btn>
        }
      >
        All notifications
      </Heading>
      <div className="inboxBar">
        <div className="tabs">
          {["All", "Unread", "Needs action"].map((label) => (
            <button
              key={label}
              aria-pressed={label === tab}
              className={label === tab ? "active" : ""}
              onClick={() => setTab(label)}
            >
              {label}
              <em>
                {filterNotifications(found, read, label, source).length +
                  inTab(label).length}
              </em>
            </button>
          ))}
        </div>
        <div className="inboxFilters">
          <label>
            <Search size={15} />
            <input
              type="search"
              aria-label="Search notifications"
              placeholder="Search notifications"
              value={q}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <Select
            label="Notification source"
            first="All sources"
            options={["Messages", "Tasks", "Files", "Reports"]}
            value={source}
            onChange={setSource}
          />
        </div>
      </div>
      <WorkspaceAlerts rows={inTab(tab)} />
      {Array.from(groups, ([heading, rows]) => (
        <section key={heading} className="inboxGroup">
          <h2>{heading}</h2>
          <div className="panel">
            {rows.map((r) => (
              <NotificationItem key={r.id} full r={r} />
            ))}
          </div>
        </section>
      ))}
      {visible.length > limit && (
        <Btn onClick={() => more(limit + 50)}>
          Show more · {visible.length - limit} remaining
        </Btn>
      )}
      {!visible.length && !inTab(tab).length && (
        <div className="inboxEmpty">
          <Empty>
            {filtered
              ? "No matching notifications."
              : tab === "Unread"
                ? "You’re caught up."
                : tab === "Needs action"
                  ? "Nothing needs your attention."
                  : "No notifications yet."}
          </Empty>
          {filtered && <Btn onClick={clear}>Clear filters</Btn>}
        </div>
      )}
    </div>
  );
}
