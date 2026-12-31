import React, { useContext, createContext, useState } from "react";
import { day } from "./seed.mjs";
import { can, current } from "./model.mjs";
import { Box, Film, Music, File, FileImage } from "lucide-react";
const ctx = createContext(),
  use = () => useContext(ctx);
const serverAccount = /** @type {HTMLMetaElement|null} */ (
  document.querySelector("meta[name='portal-user']")
);
const id = serverAccount
  ? serverAccount.content
  : new URLSearchParams(location.search).get("as") ||
    localStorage.getItem("khp-last-account") ||
    "th";
// These are live ES module bindings for this browser tab, never server state.
let people = {},
  me = {},
  manager = false;
export function installDirectory(d) {
  people = d.people;
  me = people[id];
  manager = d.rights.includes("manage");
}
export { people };
const endpoint = "/api?as=" + encodeURIComponent(id);

/** @param {any} val @param {Intl.DateTimeFormatOptions} [opt] */
const dates = (val, opt = { month: "short", day: "numeric" }) =>
  val
    ? new Date(
        typeof val === "string" ? val + "T06:00:00Z" : val,
      ).toLocaleDateString("en-US", { timeZone: "Asia/Dhaka", ...opt })
    : "Unscheduled";
const time = (t) =>
  new Date(t).toLocaleTimeString("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    minute: "2-digit",
  });
function since(t) {
  const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  return m < 1
    ? "Just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : dates(t);
}
const size = (b) =>
  b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB";
const pick = (a, k) => a.find((x) => x.id === k);
const users = (p) => Object.keys(people).filter((u) => can(p, u));
const name = (u) => u === "" ? "Unassigned" : people[u]?.name || "Former member";
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const unique = (a) => [...new Set(a)];
const pathOf = (d, k) => pick(d.projects, k)?.path || k;
const matches = (s, q) => s.toLowerCase().includes(q.toLowerCase().trim());
const fileUrl = (file, v = file.versions?.length || 1) =>
  file.versions?.[v - 1]?.demoUrl || file.demoUrl ||
  "/media?as=" + id + "&id=" + file.id + "&v=" + v;
const imgFile = (f) => /\.(png|gif|webp|jpe?g)$/i.test(f?.name);
const descendants = (d, k) =>
  d.projects
    .filter((x) => x.parent === k)
    .flatMap((x) => [x.id, ...descendants(d, x.id)]);
/** @param {{u: string, key?: string, space?: string, children?: any, className?: string}} props */
export function MemberLink({u, space = "", children = null, className = ""}) {
  const { go, d } = use();
  const label = name(u);
  if (!Object.hasOwn(people, u) || !people[u].active || (u !== d.user && !d.contacts.includes(u))) return children ?? label;
  const route = ["Members", u];
  const photo = className === "memberPhoto";
  if (space) route.push(space);
  return (
    <a className={"memberLink " + className} href={"#/" + route.join("/")}
      title={"View " + label + "’s profile"}
      aria-label={photo ? "View " + label + "’s profile" : undefined}
      onClick={(e) => {
        e.stopPropagation();
        if (e.button || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        e.preventDefault();
        go(...route);
      }}>
      {children ?? label}
    </a>
  );
}
export function MemberNames({ ids }) {
  return ids.map((u, i) => (
    <React.Fragment key={u}>{i > 0 && ", "}<MemberLink u={u} /></React.Fragment>
  ));
}
/** @param {{u: string, key?: string, s?: number, link?: boolean, space?: string}} props */
function Avatar({ u, s = 25, link = false, space = "" }) {
  if (link) return (
    <MemberLink u={u} space={space} className="memberPhoto"><Avatar u={u} s={s} /></MemberLink>
  );
  if (u === "") return (
    <svg className="avatar" width={s} height={s} aria-label="Unassigned" viewBox="0 0 40 40">
      <title>Unassigned</title>
      <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeDasharray="4 3" />
      <path d="M13 20h14" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
  const n =
      { aa: 0, nt: 1, si: 2, lk: 3, rm: 4, th: 5 }[u] ??
      (Number.parseInt(u, 16) || 0) % 6,
    skin = ["#c87d49", "#e9a775", "#e4a876", "#b76e4b", "#ac6850", "#e6ab7b"][
      n
    ];
  const hair = [
    "#362228",
    "#2c1f26",
    "#372724",
    "#231f26",
    "#261c18",
    "#362520",
  ][n];
  return (
    <svg
      className="avatar"
      width={s}
      height={s}
      viewBox="0 0 40 40"
      aria-label={name(u)}
    >
      <title>{name(u)}</title>
      <circle
        cx="20"
        cy="20"
        r="20"
        fill={
          ["#ede4d5", "#fad5bf", "#afd2dc", "#dfd6ee", "#f0c88d", "#bed8ce"][n]
        }
      />
      <path
        d={
          n === 1 || n === 3
            ? "M6 35Q6 17 10 10Q20 -4 30 10Q34 14 34 35"
            : "M10 22Q5 3 20 4Q33 2 30 22"
        }
        fill={hair}
      />
      <ellipse
        cx="20"
        cy="42"
        rx="16"
        ry="12"
        fill={
          ["#414559", "#b34430", "#245376", "#95365b", "#35463c", "#174b42"][n]
        }
      />
      <rect x="17" y="23" width="6" height="10" rx="3" fill={skin} />
      <ellipse cx="20" cy="19" rx="9.5" ry="11.3" fill={skin} />
      <path
        d={
          n % 2
            ? "M9 21Q5 5 20 5Q33 5 31 22Q27 13 18 10Q16 14 9 16"
            : "M9 18L9 6Q21 7 26 3Q34 10 30 19L26 11Q17 16 13 12Z"
        }
        fill={hair}
      />
      {n % 2 === 0 && (
        <path
          d="M10 19Q13 25 19 24Q27 26 29 20Q29 32 20 31Q11 30 10 19"
          fill={hair}
        />
      )}
      <g fill="#251a1b">
        <circle cx="16" cy="19" r="1" />
        <circle cx="24" cy="19" r="1" />
      </g>
      {(n === 5 || n === 0) && (
        <g fill="none" stroke={hair} strokeWidth="1.3">
          <circle cx="16" cy="19" r="3.5" />
          <circle cx="24" cy="19" r="3.5" />
        </g>
      )}
      <path d="M18 25q2 2 5 0" stroke="#fff3df" strokeWidth="1.3" fill="none" />
    </svg>
  );
}
function Faces({ ids, links = false }) {
  return (
    <div className="faces" title={ids.map(name).join(", ")}>
      {ids.slice(0, 3).map((u) => (
        <Avatar key={u} u={u} s={19} link={links} />
      ))}
      {ids.length > 3 && <span>+{ids.length - 3}</span>}
    </div>
  );
}
function Btn({
  icon: I = null,
  children = null,
  className = "",
  label = undefined,
  ...rest
}) {
  return (
    <button
      type="button"
      className={"btn " + className + (children ? "" : " square")}
      title={label}
      aria-label={label}
      {...rest}
    >
      {I && <I size={16} />} {children}
    </button>
  );
}
function Toggle({ on, toggle, label }) {
  return (
    <button role="switch" aria-checked={on} className="toggle" onClick={toggle}>
      <i />
      {label}
    </button>
  );
}
function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Empty({ children }) {
  return <div className="empty">{children}</div>;
}
function Select({
  options,
  value,
  onChange,
  label = undefined,
  first = undefined,
}) {
  return (
    <select
      aria-label={label}
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
    >
      {first && <option value="">{first}</option>}
      {options.map((o) => {
        let [v, n] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={v} value={v}>
            {n}
          </option>
        );
      })}
    </select>
  );
}
function Tabs({ values, active, set }) {
  return (
    <div className="tabs">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={active === v}
          className={active === v ? "active" : ""}
          onClick={() => set(v)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
function Heading({ children, actions = null, sub = null }) {
  return (
    <div className="heading">
      <div>
        <h1>{children}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row wrap">{actions}</div>
    </div>
  );
}
function workMode(d, u) {
  const last = current(d, u);
  if (last && (last.dir === "IN" || day(last.at) === day()))
    return last.source === "WFH" ? "WFH" : "Studio";
  return people[u].mode;
}
function status(d, u) {
  const e = current(d, u);
  if (people[u].mode === "Remote") return "Attendance not required";
  if (e?.dir === "IN")
    return Date.now() - e.at > 16 * 3600000 ? "Missing check-out" : "On shift";
  return e && day(e.at) === day() ? "Checked out" : "Not checked in";
}

// Keep filters with this history entry only, so another user's view starts fresh.
function useViewSetting(key, initial) {
  const [value, set] = useState(() => history.state?.view?.[key] ?? initial);
  return [
    value,
    (next) => {
      const resolved = typeof next === "function" ? next(value) : next;
      history.replaceState(
        { ...history.state, view: { ...history.state?.view, [key]: resolved } },
        "",
      );
      set(resolved);
    },
  ];
}

function FileSymbol({ file }) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (imgFile(file)) return <FileImage size={20} color="#577b71" />;
  if (["mp4", "mov", "webm"].includes(ext))
    return <Film size={20} color="#7d708f" />;
  if (["wav", "mp3", "ogg"].includes(ext))
    return <Music size={20} color="#596f82" />;
  if (["blend", "fbx", "obj", "stl"].includes(ext))
    return <Box size={20} color="#996c45" />;
  return <File size={20} color="#617370" />;
}

function Badge({ value }) {
  return (
    <span
      className={
        "badge " +
        (value === "Completed" || value === "Approved"
          ? "positive"
          : /review/i.test(value)
            ? "violet"
            : /block|pending|changes/i.test(value)
              ? "amber"
              : value === "Submitted"
                ? "blue"
                : "")
      }
    >
      {value}
    </span>
  );
}

export {
  ctx,
  use,
  id,
  me,
  manager,
  endpoint,
  dates,
  time,
  since,
  size,
  pick,
  users,
  name,
  plural,
  unique,
  pathOf,
  matches,
  fileUrl,
  imgFile,
  descendants,
  Avatar,
  Faces,
  Btn,
  Toggle,
  Field,
  Empty,
  Select,
  Tabs,
  Heading,
  workMode,
  status,
  useViewSetting,
  Badge,
  FileSymbol,
};
