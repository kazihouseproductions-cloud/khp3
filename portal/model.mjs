import { readerView, changeReader } from "./attendance.mjs";
import { staffView, editSelf, financeView, journalChange } from "./staff.mjs";
import {
  tools,
  boardSummary,
  references,
  visibleReferences,
  setTaskRefs,
  resolveReference,
} from "./creative-links.mjs";
import { day } from "./business-date.mjs";
import { people as original, library } from "./seed.mjs";
import {
  canLinkAsset,
  changeProduction,
  pinsForBoard,
  deliveryTakes,
} from "./production.mjs";
import {
  getOrg,
  active,
  roleOf,
  allowed,
  teamUsers,
  teamGrant,
  personKeys,
  profile,
  projectAccess,
  ancestry,
  requestRoute,
  supervisorOf,
  reportsOf,
  accessSource,
} from "./organization.mjs";
import { changeOrganization } from "./administration.mjs";
import { changePicture, visiblePictures, saveLayout } from "./picture.mjs";
import {
  moduleRights,
  projectData,
  kindOf,
  spaceView,
  changeSpace,
  planWork,
  createStructure,
} from "./spaces.mjs";
import { requestTypes } from "./requests.mjs";
import {
  validDay,
  reviewTask,
  preserveReview,
  closeExtension,
  extendDelivery,
  pendingExtension,
  mentionedUsers,
} from "./task-work.mjs";
import { requestView, fileRequest, actOnRequest } from "./requests.mjs";
export const lead = (u, org = getOrg()) => allowed(org, u, "manage");
export const can = (p, u) =>
  p &&
  (p.participants
    ? p.participants.includes(u)
    : !process.env.KHP_AUTH && (allowed(getOrg(), u, "all") || p.members.includes(u)));
export const current = (d, u) =>
  d.events
    .filter((e) => e.user === u && !e.issue)
    .sort((a, b) => a.at - b.at)
    .at(-1);
const channel = (pid, u, available, teams) =>
  teams.some((t) => pid === "team:" + t.id) ||
  available.some(
    (other) => other !== u && pid === "dm:" + [u, other].sort().join(":"),
  );
export function audience(projects, target, teams = []) {
  if (target.startsWith("dm:")) return target.slice(3).split(":");
  if (target.startsWith("team:"))
    return teams.find((t) => "team:" + t.id === target)?.participants || [];
  const p = projects.find((p) => p.id === target);
  return p?.participants || (process.env.KHP_AUTH ? [] : Object.keys(original).filter((k) => can(p, k)));
}
export function destinations(projects, target, teams = []) {
  if (!target.includes(":")) return projects.filter((p) => p.id === target);
  const participants = audience(projects, target, teams);
  if (!participants.length) return [];
  return projects.filter((p) => participants.every((u) => can(p, u)));
}
export function messageLinks(m) {
  if (m.links) return m.links;
  return [
    ...(m.file ? [{ kind: "File", id: m.file, version: m.version }] : []),
    ...(m.task ? [{ kind: "Task", id: m.task }] : []),
  ];
}
export const messageTitle = (m) =>
  m.text ||
  messageLinks(m)
    .map((x) => x.kind)
    .join(" · ") ||
  "Attachment unavailable";
function need(test, msg = "You do not have access to this action.") {
  if (!test) throw Error(msg);
}
const required = (v) => {
  need(typeof v === "string" && v.trim(), "Please enter a value.");
  return v.trim();
};
const uid = () => crypto.randomUUID();
export function view(d, u) {
  const org = getOrg(d);
  need(active(org, u), "This account is unavailable.");
  const rights = roleOf(org, u).permissions;
  const admin = rights.includes("admin"),
    share = rights.includes("share");
  const projects = d.projects
    .map(({ rules, ...p }) => {
      const { participants, managers, approvers, fixed } = projectAccess(
        org,
        d.projects,
        { ...p, rules },
      );
      return {
        ...p,
        members: p.members.filter((k) => active(org, k)),
        participants,
        moduleRights: moduleRights(
          projectData(d, { ...p, participants }),
          u,
          managers,
        ),
        managers,
        approvers,
        ...(admin ? { rules } : {}),
        ...(admin || (share && p.parent)
          ? {
              fixed: admin
                ? fixed
                : Object.fromEntries(
                    Object.keys(fixed).map((k) => [
                      k,
                      participants.includes(k)
                        ? "Managed in Admin"
                        : "Excluded",
                    ]),
                  ),
            }
          : {}),
        path: ancestry(d.projects, p)
          .reverse()
          .map((x) => x.name)
          .join(" / "),
      };
    })
    .filter(
      (p) =>
        can(p, u) &&
        (!d.recycle || !ancestry(d.projects, p).some((x) => d.recycle[x.id])),
    );
  const owns = (r) => projects.some((p) => p.id === r.project);
  const teams = org.teams
    .filter((t) => teamUsers(org, t).includes(u))
    .map((t) => {
      const participants = teamUsers(org, t);
      const visible = projects
        .filter(
          (p) =>
            t.projects.includes(p.id) ||
            teamGrant(
              ancestry(
                d.projects,
                d.projects.find((x) => x.id === p.id),
              ),
              "team:" + t.id,
            ).ok ||
            (t.type === "Department" &&
              d.tasks.some(
                (x) => x.project === p.id && t.members.includes(x.owner),
              )),
        )
        .map((p) => p.id);
      return {
        ...t,
        members: t.members.filter((k) => active(org, k)),
        projects: visible,
        participants,
      };
    });
  const directory = personKeys(org).filter(
    (k) =>
      admin ||
      k === u ||
      (!roleOf(org, u).restricted && !roleOf(org, k).restricted) ||
      projects.some((p) => can(p, k)) ||
      teams.some((t) => t.participants.includes(k)) ||
      supervisorOf(org, u) === k ||
      supervisorOf(org, k) === u,
  );
  const posts = d.posts
    .filter((m) => owns(m) || channel(m.project, u, directory, teams))
    .sort((a, b) => a.at - b.at)
    .map((m) =>
      m.folder && !projects.some((p) => p.id === m.folder)
        ? {
            id: m.id,
            author: m.author,
            at: m.at,
            parent: m.parent,
            project: m.project,
            text: m.text,
            links: [],
            restricted: true,
          }
        : m,
    );
  const reportRoutes = Object.fromEntries(
    requestTypes.map((k) => [k, requestRoute(org, k, u)]),
  );
  const reports = d.reports
    .map((r) => requestView(r, org))
    .filter((x) => x.user === u || x.assigned === u)
    .map((r) => ({
      ...r,
      escalation: requestRoute(org, r.type, r.user).escalation,
      task:
        r.task && d.tasks.some((t) => t.id === r.task && owns(t))
          ? r.task
          : undefined,
    }));
  const assets = d.deployed
    ? []
    : roleOf(org, u).restricted
      ? library.filter((a) => d.refs.some((r) => owns(r) && r.asset === a.id))
      : library;
  const boards = d.boards
    .filter(owns)
    .filter(
      (b) =>
        projects.find((p) => p.id === b.project).moduleRights[
          kindOf(b.type)
        ] !== "Off",
    )
    .map((b) => ({
      ...b,
      ...boardSummary(b, d.documents?.[b.id], d.files),
      owner: b.owner || { b1: "th", b2: "aa", b3: "lk" }[b.id] || "th",
    }));
  const tasks = d.tasks.filter(owns),
    files = d.files.filter(owns);
  for (const b of boards)
    if (b.type === "Moodboard") {
      const pins = pinsForBoard(
        { boards, tasks, files },
        b,
        d.documents?.[b.id],
      );
      if (pins.length) b.pins = pins;
    }
  const events = d.events.filter(
    (x) => rights.includes("attendance") || x.user === u,
  );
  const names = new Set([
    ...directory,
    ...teams.flatMap((t) => t.participants),
    ...Object.values(reportRoutes).map((r) => r.owner),
    ...reports.flatMap((r) => [
      r.assigned,
      r.user,
      r.escalation,
      ...r.events.flatMap((x) => [x.by, x.assigned]),
    ]),
    ...posts.map((m) => m.author),
    ...tasks.flatMap((t) => [t.owner, ...t.history.map((x) => x.by)]),
    ...boards.map((b) => b.owner),
    ...files.flatMap((f) => f.versions.map((v) => v.owner)),
    ...events.map((e) => e.user),
  ]);
  if (admin || rights.includes("attendance"))
    for (const k of Object.keys(org.people)) names.add(k);
  const people = Object.fromEntries(
    [...names]
      .filter((k) => Object.hasOwn(org.people, k))
      .map((k) => [k, profile(org, k)]),
  );
  return {
    deployed: !!d.deployed,
    rev: d.rev,
    contentRev: d.contentRev || 1,
    user: u,
    people,
    rights,
    orgVersion: org.version,
    ...(admin
      ? {
          admin: org,
          recycle: d.projects
            .filter((x) => d.recycle?.[x.id])
            .map(({ id, name }) => ({ id, name, at: d.recycle[id].at })),
        }
      : {}),
    supervisor: supervisorOf(org, u),
    directReports: reportsOf(org, u),
    reportRoutes,
    reviewer:
      rights.includes("supervise") || reports.some((r) => r.assigned === u),
    projects,
    ...staffView(d, u, teams, projects, tasks),
    ...financeView(d, u),
    ...spaceView(d, u, projects, teams, boards, files, tasks, rights),
    tasks,
    ...(d.deployed
      ? {
          earlierUpdates: Object.values(d.notices?.[u] || {}).filter((n) =>
            n.task
              ? tasks.some((t) => t.id === n.task)
              : reports.some((r) => r.id === n.request),
          ),
        }
      : {}),
    taskReferences: visibleReferences(d, tasks, files, boards),
    shoots: projects.flatMap((p) =>
      p.moduleRights.story === "Off"
        ? []
        : d.studio?.stories?.[p.id]?.shoots || [],
    ),
    storyboards: projects.flatMap((p) => {
      if (p.moduleRights.story === "Off") return [];
      const story = d.studio?.stories?.[p.id];
      if (!story?.panels) return [];
      return [
        {
          project: p.id,
          updated: story.updated,
          script: p.moduleRights.writer === "Off" ? undefined : story.script,
          flow: story.flow,
          panels: story.panels,
          seenEdges: story.seenEdges,
        },
      ];
    }),
    pictures: visiblePictures(d, files, rights.includes("manage")),
    contacts: directory,
    teams,
    files,
    posts,
    read: d.read[u] || [],
    refs: d.refs.filter(owns),
    connections: (d.connections || []).filter(
      (e) =>
        owns(e) &&
        [e.from, e.to].every(
          (r) => !kindOf(r.kind) || boards.some((b) => b.id === r.id),
        ),
    ),
    library: assets,
    restrictedLibrary: !!roleOf(org, u).restricted,
    boards,
    reports,
    events,
    delayed: d.delayed,
    ...readerView(d, u),
    prefs: d.prefs[u] || {},
  };
}
export function apply(d, u, a, now = Date.now()) {
  const org = getOrg(d),
    people = org.people;
  const v = view(d, u),
    p = v.projects.find((x) => x.id === a.project),
    t = v.tasks.find((x) => x.id === a.task);
  const f = v.files.find((x) => x.id === a.file);
  const manager = v.rights.includes("manage"),
    admin = v.rights.includes("admin"),
    approve = v.rights.includes("approve");
  const event = () => ({ by: u, at: now });
  const log = (task, text, kind) =>
    task.history.unshift({ ...event(), text, kind });
  const ownTask = () => need(t && (manager || t.owner === u));
  const members = (x) => x.participants;
  switch (a.op) {
    case "reader":
      changeReader(d, u, a, now);
      break;
    case "profile":
      editSelf(d, u, a, now);
      break;
    case "journal":
      journalChange(d, u, a, now);
      break;
    case "recycle": {
      need(admin);
      const root = d.projects.find((x) => x.id === a.project && !x.parent);
      need(root);
      if (a.restore) {
        need(d.recycle?.[root.id]);
        delete d.recycle[root.id];
      } else {
        need(p && a.confirm === root.name, "Enter the exact project name.");
        (d.recycle ??= {})[root.id] = event();
      }
      break;
    }
    case "space":
      changeSpace(d, v, a, now);
      break;
    case "planWork":
      planWork(d, v, a, now, apply);
      break;
    case "picture":
      changePicture(d, v, p, f, a, now);
      break;
    case "layout":
      saveLayout(d, v, p, a);
      break;
    case "organization": {
      const plan = changeOrganization(d, u, a, now);
      if (!a.preview) {
        d.contentRev = ++d.rev;
      }
      return plan;
    }
    case "project": {
      need(a.project ? manager && p : admin);
      const name = required(a.name);
      need(
        !d.projects.some(
          (x) =>
            x.parent === a.project &&
            x.name.toLowerCase() === name.toLowerCase(),
        ),
        "This name already exists here.",
      );
      const phases = a.phases.map(required);
      need(
        new Set(phases.map((x) => x.toLowerCase())).size === phases.length,
        "Use distinct names.",
      );
      function create(name, parent) {
        const project = {
          id: uid(),
          name,
          parent,
          members: [],
          phases: [...phases],
          done: phases.at(-1),
        };
        if (!accessSource(org, d.projects, project, u).ok)
          project.members.push(u);
        d.projects.push(project);
        return project;
      }
      const project = create(name, a.project);
      createStructure(d, project, a, create);
      break;
    }
    case "members": {
      need(p && (admin || (v.rights.includes("share") && p.parent)));
      need(
        Array.isArray(a.members) &&
          a.members.every(
            (k) =>
              (active(org, k) && v.contacts.includes(k)) ||
              p.members.includes(k),
          ),
      );
      const target = d.projects.find((x) => x.id === p.id);
      const suspended = target.members.filter((k) => !active(org, k));
      const next = {
        ...target,
        members: [...new Set([...a.members, ...suspended])],
      };
      for (const k of new Set([...p.members, ...a.members]))
        if (p.members.includes(k) !== a.members.includes(k)) {
          need(
            !p.fixed[k],
            "This grant is controlled in Admin → Project access.",
          );
        }
      need(
        !v.tasks.some(
          (t) =>
            t.project === p.id &&
            p.done !== t.phase &&
            !accessSource(org, d.projects, next, t.owner).ok,
        ),
        "Reassign their active tasks first or use Admin → Project access to hand off work.",
      );
      const logOrg = (d.organization ??= structuredClone(org));
      const changes = [...new Set([...p.members, ...a.members])]
        .filter((k) => p.members.includes(k) !== a.members.includes(k))
        .map(
          (k) =>
            (a.members.includes(k) ? "Added " : "Removed ") + people[k].name,
        );
      if (changes.length)
        logOrg.history.unshift({
          by: u,
          at: now,
          version: ++logOrg.version,
          kind: "members",
          title: "Membership · " + p.path,
          details: changes,
        });
      target.members = next.members;
      break;
    }
    case "phases": {
      need(manager && p);
      const phases = a.rows.map((r) => required(r.name));
      need(
        phases.length &&
          new Set(phases.map((x) => x.toLowerCase())).size === phases.length &&
          phases.includes(a.done),
        "Use unique phase names and one completion phase.",
      );
      for (const x of v.tasks.filter((x) => x.project === p.id)) {
        const dest =
          a.rows.find((r) => r.old === x.phase)?.name?.trim() ||
          a.move[x.phase];
        need(
          phases.includes(dest),
          "Choose a destination for each removed phase.",
        );
        if (x.phase !== dest) {
          log(x, x.phase + " → " + dest);
          x.phase = dest;
        }
        if (dest === a.done) closeExtension(x, u, now, "Task completed");
      }
      Object.assign(
        d.projects.find((x) => x.id === p.id),
        { phases, done: a.done },
      );
      break;
    }
    case "task": {
      need(
        p && p.phases.includes(a.phase) && members(p).includes(a.owner),
        "Check project, phase and assignee.",
      );
      need(
        manager || a.owner === u,
        "Only a manager can assign work to someone else.",
      );
      if (a.task) {
        ownTask();
        need(t.project === p.id);
      }
      need(
        !a.start || !a.due || a.start <= a.due,
        "Start must come before the deadline.",
      );
      need(!a.file || f?.project === p.id, "Link a file from this project.");

      need(
        (!a.start || validDay(a.start)) && (!a.due || validDay(a.due)),
        "Choose valid dates.",
      );
      need(
        !a.checks ||
          (Array.isArray(a.checks) &&
            a.checks.every(
              (c) =>
                Array.isArray(c) &&
                typeof c[0] === "string" &&
                c[0].trim() &&
                typeof c[1] === "boolean",
            )),
        "Check the checklist items.",
      );
      const item = t || {
        id: uid(),
        project: p.id,
        history: [],
        review: "",
        requestKey: a.requestKey,
      };
      if (f) need(Number.isInteger(a.version) && f.versions[a.version - 1]);
      const title = required(a.title);
      if (a.department !== undefined) {
        need(typeof a.department === "string" && a.department.length <= 65);
        item.department = a.department.trim();
      }
      if (a.group !== undefined) {
        need(
          !a.group ||
            v.spaces["p:" + p.id].groups
              .find((g) => g.id === a.group)
              ?.members.includes(a.owner),
          "Choose a team member as the assignee.",
        );
        item.group = a.group;
      }
      if (a.references !== undefined) setTaskRefs(d, v, item, a.references);
      const changedOwner = t && t.owner !== a.owner;
      const changedDue = t && (t.due || "") !== (a.due || "");
      if (changedDue && t.due) {
        need(manager, "Ask for a deadline extension from the task.");
        need(
          !pendingExtension(t),
          "Decide the pending extension before changing this date.",
        );
        need(
          !a.due || a.due < t.due,
          "Use Extend deadline to record the reason.",
        );
      }
      if (
        t &&
        ((item.file || "") !== (a.file || "") ||
          (f && item.version !== a.version))
      )
        preserveReview(t);
      if (t && (changedOwner || a.phase === p.done))
        closeExtension(
          t,
          u,
          now,
          changedOwner ? "Task reassigned" : "Task completed",
        );
      if (changedDue)
        log(
          t,
          "Deadline · " +
            (t.due || "Unscheduled") +
            " → " +
            (a.due || "Unscheduled"),
          "Deadline changed",
        );
      log(
        item,
        !t
          ? "Created task"
          : changedOwner
            ? "Assigned to " + people[a.owner].name
            : t.phase === a.phase
              ? "Updated details"
              : t.phase + " → " + a.phase,
        !t || changedOwner ? "Assigned work" : "Task updated",
      );
      Object.assign(item, {
        title,
        description: a.description,
        owner: a.owner,
        priority: a.priority,
        start: a.start,
        due: a.due,
        phase: a.phase,
        blocked: a.blocked,
        checks: a.checks || [],
        file: a.file,
        version: a.version,
      });
      if (!t) d.tasks.unshift(item);
      break;
    }
    case "linkTask": {
      ownTask();
      need(t.project === p?.id);
      setTaskRefs(d, v, t, [...(v.taskReferences[t.id] || []), a.reference]);
      log(t, "Linked a project reference", "Task updated");
      break;
    }
    case "move":
      ownTask();
      need(p && p.id === t.project && p.phases.includes(a.phase));
      if (a.phase === p.done) closeExtension(t, u, now, "Task completed");
      log(t, t.phase + " → " + a.phase);
      t.phase = a.phase;
      break;
    case "check": {
      ownTask();
      if (a.index == null) {
        const text = required(a.text);
        t.checks.push([text, false]);
        log(t, "Added checklist item · " + text);
      } else {
        need(
          Number.isInteger(a.index) &&
            t.checks[a.index] &&
            typeof a.done === "boolean",
        );
        t.checks[a.index][1] = a.done;
        log(
          t,
          (a.done ? "Checked" : "Reopened") + " · " + t.checks[a.index][0],
        );
      }
      break;
    }
    case "extension": {
      need(t);
      const project = v.projects.find((x) => x.id === t.project);
      extendDelivery(t, project, a, u, manager, now);
      break;
    }
    case "review": {
      need(t);
      const take =
        a.take &&
        deliveryTakes(v, t).find(
          (x) => x.id === a.take.id && x.clip === a.take.clip,
        );
      if (a.take)
        need(
          a.status === "Submitted" &&
            take &&
            take.file === a.file &&
            take.version === a.version &&
            take.take === a.take.take,
          "This take changed. Reopen the shot to confirm the current version.",
        );
      reviewTask(t, v.files, a, u, manager, approve, now);
      if (take) t.deliveries.at(-1).source = take;
      break;
    }
    case "post": {
      need(p || channel(a.project, u, v.contacts, v.teams));
      need(
        !a.parent ||
          v.posts.some(
            (m) => m.id === a.parent && m.project === a.project && !m.parent,
          ),
      );
      const parent = a.parent && v.posts.find((x) => x.id === a.parent);
      const taskId = a.taskId || parent?.taskId;
      if (taskId) {
        need(
          p && v.tasks.some((x) => x.id === taskId && x.project === p.id),
          "Task unavailable in this project.",
        );
        need(
          !parent ||
            parent.taskId === taskId ||
            (!parent.taskId &&
              messageLinks(parent).some(
                (l) => l.kind === "Task" && l.id === taskId,
              )),
          "This reply belongs to a different task.",
        );
      }
      if (a.replyTo)
        need(
          parent &&
            v.posts.some(
              (x) =>
                x.project === a.project &&
                x.id === a.replyTo &&
                (x.id === parent.id || x.parent === parent.id),
            ),
        );
      const raw = messageLinks(a);
      const folder = p?.id || a.folder;
      need(
        !raw.length ||
          destinations(v.projects, a.project, v.teams).some(
            (x) => x.id === folder,
          ),
        "Choose a project shared by everyone in this conversation.",
      );
      const links = raw.map((link) => {
        const { kind, id } = link;
        if (kind === "File") {
          const file = v.files.find((x) => x.id === id && x.project === folder);
          const version = link.version ?? file?.versions.length;
          need(
            file && Number.isInteger(version) && file.versions[version - 1],
            "File revision unavailable in this project.",
          );
          return { kind, id, version };
        }
        if (kind === "Task")
          need(
            id !== taskId &&
              v.tasks.some((x) => x.id === id && x.project === folder),
          );
        else return resolveReference(v, folder, link);
        return { kind, id };
      });
      const text = typeof a.text === "string" ? a.text.trim() : "";
      need(text || links.length, "Write a message or add an attachment.");
      const mentions = mentionedUsers(
        text,
        audience(v.projects, a.project, v.teams).filter((k) => k !== u),
        people,
      );
      d.posts.push({
        id: uid(),
        project: a.project,
        parent: a.parent,
        taskId,
        replyTo: a.replyTo,
        text,
        at: now,
        author: u,
        folder: links.length ? folder : undefined,
        links,
        mentions,
      });
      break;
    }
    case "read":
      d.read[u] = [
        ...new Set([...v.read, ...a.ids.filter((x) => typeof x === "string")]),
      ].slice(-5000);
      break;
    case "useAsset":
    case "connectWork":
    case "captionPanel":
    case "movePanel":
    case "disconnectWork":
      changeProduction(d, v, p, a, u, now);
      break;
    case "ref":
      need(
        p &&
          v.library.some((x) => x.id === a.asset) &&
          canLinkAsset(v, p.id, a.asset),
      );
      if (!v.refs.some((r) => r.project === p.id && r.asset === a.asset))
        d.refs.push({ project: p.id, asset: a.asset, ...event() });
      break;
    case "upload": {
      need(p && a.blob && (!a.file || f?.project === p.id));
      const name = required(a.name);
      need(
        !f ||
          f.name.split(".").pop().toLowerCase() ===
            name.split(".").pop().toLowerCase(),
        "Choose the same format for a revision.",
      );
      need(
        f ||
          !v.files.some(
            (x) =>
              x.project === p.id && x.name.toLowerCase() === name.toLowerCase(),
          ),
        "File exists. Open it to add a revision, or rename your file.",
      );
      const file = f || { id: uid(), name, project: p.id, versions: [] };
      file.versions.push({ owner: u, src: a.blob, at: now, size: a.size });
      if (!f) d.files.unshift(file);
      if (!f && a.destination)
        changeSpace(
          d,
          { ...v, files: [...v.files, file] },
          {
            op: "space",
            action: "entry",
            space: a.destination.space,
            value: {
              kind: "File",
              name,
              parent: a.destination.parent,
              ref: file.id,
            },
          },
          now,
        );
      if (a.delivery) {
        const work = v.tasks.find(
          (x) => x.id === a.delivery.task && x.project === p.id,
        );
        need(work, "Choose a task in this project.");
        reviewTask(
          work,
          d.files,
          {
            status: "Submitted",
            file: file.id,
            version: file.versions.length,
            note: a.delivery.note,
          },
          u,
          manager,
          approve,
          now,
        );
      }
      break;
    }
    case "scriptScene": {
      const b = d.boards.find(
        (x) => x.id === a.id && x.type === "Cutroom" && x.project === p?.id,
      );
      need(p && b && p.moduleRights.writer === "Edit");
      need(!d.studio?.scripts?.[b.id], "Open Cutroom to edit the screenplay.");
      need(
        b.revision === a.expected,
        "This script changed. Reopen the scene to see the latest edit.",
      );
      const existing = b.scenes.find((s) => s.id === a.scene);
      need(!a.scene || existing, "Scene unavailable.");
      const heading = required(a.heading);
      need(
        heading.length <= 160 &&
          typeof a.body === "string" &&
          a.body.length <= 50000,
        "Check the scene length.",
      );
      const refs = references(v, b.project, a.refs || [], existing?.refs);
      const scene = existing || { id: uid() };
      Object.assign(scene, { heading, body: a.body.trim(), refs });
      if (!existing) b.scenes.push(scene);
      Object.assign(b, {
        updated: now,
        editor: u,
        count: b.scenes.length,
        revision: b.revision + 1,
      });
      break;
    }
    case "creative": {
      const board = v.boards.find((x) => x.id === a.id);
      need(
        board &&
          board.project === a.project &&
          board.type !== "Cutroom" &&
          (board.type !== "SceneFlow" || p.moduleRights.flow === "Edit"),
      );
      const doc = a.doc;
      need(
        (d.documents?.[board.id]?.revision ?? 0) === a.expected &&
          doc.revision === a.expected + 1,
        "A newer edit exists. Reopen the editor to see it.",
      );
      const mood = board.type === "Moodboard";
      const content = mood ? doc.present?.items : doc.project?.clips;
      need(Array.isArray(content));
      const title = required(mood ? doc.title : doc.project.title);
      d.documents ??= {};
      d.documents[board.id] = doc;
      Object.assign(
        d.boards.find((x) => x.id === board.id),
        { name: title, updated: now, editor: u, count: content.length },
      );
      break;
    }
    case "board": {
      need(
        p &&
          tools.includes(a.type) &&
          (!kindOf(a.type) || p.moduleRights[kindOf(a.type)] === "Edit"),
      );
      d.boards.push({
        id: uid(),
        type: a.type,
        ...(a.type === "Cutroom" ? { scenes: [], revision: 0, count: 0 } : {}),
        name: required(a.name),
        project: p.id,
        items: [],
        owner: u,
        updated: now,
      });
      if (a.destination)
        changeSpace(
          d,
          { ...v, boards: [...v.boards, d.boards.at(-1)] },
          {
            action: "entry",
            space: a.destination.space,
            value: {
              kind: "Module",
              name: a.name,
              tool: a.destination.tool,
              parent: a.destination.parent,
              ref: d.boards.at(-1).id,
            },
          },
          now,
        );
      break;
    }
    case "pin": {
      const b = v.boards.find((x) => x.id === a.id);
      need(
        b &&
          b.type !== "Cutroom" &&
          f &&
          b.project === f.project &&
          (b.type !== "SceneFlow" ||
            v.projects.find((p) => p.id === b.project)?.moduleRights.flow ===
              "Edit"),
      );
      if (!b.items.includes(f.id)) b.items.push(f.id);
      break;
    }
    case "report":
      fileRequest(d, u, a, now, v);
      break;
    case "decision":
      actOnRequest(d, u, a, now);
      break;
    case "prefs":
      need(
        !Object.hasOwn(a.value, "layouts"),
        "Use the project layout controls.",
      );
      d.prefs[u] = { ...v.prefs, ...a.value };
      break;
    case "delay":
      need(admin && !d.deployed);
      d.delayed = !d.delayed;
      break;
    case "device":
    case "wfh": {
      const remote = a.op === "wfh",
        user = remote ? u : a.user;
      need(
        remote
          ? people[u].mode !== "Remote"
          : !d.deployed &&
              admin &&
              active(org, user) &&
              people[user].mode !== "Remote",
      );
      need(["IN", "OUT"].includes(a.dir) && a.key);
      const source = remote ? "WFH" : "Device";
      if (
        d.events.some(
          (e) => e.id === a.key && e.user === user && e.source === source,
        )
      )
        return;
      const prev = current(d, user),
        at = remote ? now : a.at || now;
      need(Number.isFinite(at) && at <= now);
      let issue =
        prev && at <= prev.at
          ? "Out of order"
          : (prev?.dir === "IN") === (a.dir === "IN")
            ? "Unexpected " + a.dir
            : "";
      if (prev?.dir === "IN" && prev.source !== source)
        issue = "Conflicting attendance source";
      if (remote) need(!issue, "Shift changed. Check the latest session.");
      const workDate =
        a.dir === "OUT" && prev && !issue
          ? prev.workDate || day(prev.at)
          : day(at);
      d.events.push({
        id: a.key,
        user,
        at,
        received: now,
        dir: a.dir,
        source,
        mode: remote ? "WFH" : "Studio",
        workDate,
        issue,
      });
      break;
    }
    default:
      throw Error("Unknown action.");
  }
  d.rev++;
  if (
    ![
      "read",
      "prefs",
      "layout",
      "post",
      "device",
      "wfh",
      "report",
      "decision",
      "delay",
      "creative",
    ].includes(a.op)
  )
    d.contentRev = d.rev;
}
