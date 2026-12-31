// Imported only by the synthetic, browser-resident demo. The normal Portal
// transport and its records, permissions and review decisions stay unchanged.
import { digest } from "lib0/hash/sha256";
import { toHexString } from "lib0/buffer";
import { encodeUtf8 } from "lib0/string";
import { apply, view } from "./model.mjs";
import {
  projectAccess,
  workError,
  childrenOpen,
  assignedReviewer,
} from "./frontend-rules.mjs";
import { reviewTask } from "./task-work.mjs";
import { refKey, resolveReference } from "./creative-links.mjs";
import {
  cardSelection,
  cardSource,
  prepareMessage,
} from "./module-threads.mjs";
import { studioCommand } from "./studio/commands.mjs";
import { studioContext, studioDesk, readModule } from "./studio/records.mjs";
import { active } from "./organization.mjs";
import { directoryPost } from "./demo-members.mjs";
import { stageFeedback } from "./feedback-release.mjs";
import { studioRoute } from "./studio/routes.mjs";
import { isTeamRoute } from "./studio/team-routes.mjs";

function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
const canonical = (value) =>
  JSON.stringify(value, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  );
const fingerprint = (payload) =>
  toHexString(digest(encodeUtf8(canonical(payload))));
const conflict = "This delivery ID already belongs to a different message.";
const byId = (rows) => new Map(rows.map((x) => [x.id, x]));

export function checkPostRetry(d, key, action) {
  const previous = d.browserDeliveries?.["post/" + key];
  if (previous) check(previous === fingerprint(action), conflict, 409);
}

function assignment(ids, owner, assignees, supervisor) {
  const members = new Set(ids);
  check(
    (!owner || members.has(owner)) && (!supervisor || members.has(supervisor)),
    "Choose members of this project.",
  );
  const assigned = [...new Set([owner, ...(assignees || [])].filter(Boolean))];
  check(
    assigned.every((x) => members.has(x)),
    "Assignee unavailable.",
  );
  return {
    owner: owner || assigned[0] || "",
    studioAssignees: assigned,
    studioSupervisor: supervisor || "",
  };
}

function applyAssignment(job, plan, priorOwner) {
  Object.assign(job, plan);
  const event = job.history[0];
  if (!job.owner && priorOwner !== undefined && event) {
    if (priorOwner) {
      event.text = "Returned to unassigned work";
      event.kind = "Task updated";
    } else if (event.text?.startsWith("Assigned to ")) {
      event.text = "Updated details";
      event.kind = "Task updated";
    }
  }
}

// Runs inside the demo's existing IndexedDB transaction, before a conditional
// workspace read can return 204. Re-resolve the author and saved document.
// A queue snapshot is a pointer, never authority to publish its stale contents.
export function releaseProjectFeedback(state, viewer, now = Date.now()) {
  const desks = state.studio?.desks;
  if (!desks) return;
  const due = Object.entries(desks).flatMap(([project, desk]) =>
    (desk.feedbackQueue || [])
      .filter(
        (row) =>
          row.scope === "p/" + project &&
          row.board &&
          row.item?.id &&
          now - Number(row.item.created) >= 3600000,
      )
      .map((row) => ({ project, row })),
  );
  if (!due.length) return;
  const visible = view(state, viewer);
  for (const { project, row } of due) {
    const p = visible.projects.find((x) => x.id === project);
    if (!p) continue;
    const ids = p.participants.filter(
      (id) => visible.people[id]?.name === row.by,
    );
    if (ids.length !== 1 || !active(state.organization, ids[0])) continue;
    const query = { project, flow: row.board };
    // Stage each release separately. A stale board or invalid plan must not
    // leave a parent behind, consume the note or block other projects.
    try {
      const draft = structuredClone(state),
        c = studioContext(draft, ids[0], query);
      if (currentAccess(c).flow !== "Edit" || c.flow?.id !== row.board)
        continue;
      const source = readModule(c, "flow").data;
      const snapshot = deskView(c, studioDesk(c));
      if (!stageFeedback(snapshot, source, c.v.boards, project, row, now))
        continue;
      browserStudio(c, "state", query, true, snapshot);
      Object.assign(state, draft);
    } catch {
      // Preserve the queued row on a rejected update. The editor can retry it.
      continue;
    }
  }
}

function projectFlags(d, id) {
  return { writer: true, flow: true, ...d.studio?.desks?.[id]?.browserFlags };
}
function deskBucket(d, id) {
  return (((d.studio ??= {}).desks ??= {})[id] ??= { jobs: {}, messages: {} });
}
function currentAccess(c, user = c.u) {
  return projectAccess(c.v, c.p, user, projectFlags(c.d, c.p.id));
}
function setEnabled(c, flags) {
  const old = projectFlags(c.d, c.p.id);
  const next = {
    writer: flags?.writer ?? old.writer,
    flow: flags?.flow ?? old.flow,
  };
  if (next.writer === old.writer && next.flow === old.flow) return;
  check(
    c.manager &&
      typeof next.writer === "boolean" &&
      typeof next.flow === "boolean",
    "A project lead must change module access.",
    403,
  );
  deskBucket(c.d, c.p.id).browserFlags = next;
}
export function browserWorkspace(state, out) {
  out.itemMessages = [];
  const projects = byId(out.projects);
  for (const p of out.projects) {
    p.moduleFlags = projectFlags(state, p.id);
    p.moduleRights = projectAccess(out, p);
    const desk = state.studio?.desks?.[p.id];
    if (!desk) continue;
    if (p.moduleRights.writer !== "Off")
      out.itemMessages.push(...(desk.itemMessages || []));
    for (const t of out.tasks.filter((t) => t.project === p.id)) {
      const job = desk.jobs[t.id];
      if (!job) continue;
      const plan = out.production[p.id]?.jobs?.[t.id];
      if (plan && job.progress != null) plan.progress = job.progress;
      if (job.seconds != null) t.seconds = job.seconds;
    }
  }
  out.boards = out.boards.filter((b) => {
    const rights = projects.get(b.project)?.moduleRights;
    return (
      (b.type === "SceneFlow"
        ? rights?.flow
        : ["Cutroom", "Moodboard"].includes(b.type)
          ? rights?.writer
          : null) !== "Off"
    );
  });
  return out;
}

export function browserAction(d, u, action, key) {
  if (action.op === "moduleSwitch") {
    const c = studioContext(d, u, { project: action.project });
    setEnabled(c, action.flags);
    d.contentRev = ++d.rev;
    return;
  }
  const job =
    (action.task || action.delivery?.task) &&
    d.tasks.find((t) => t.id === (action.task || action.delivery?.task));
  if (action.op === "creative" || action.op === "board") {
    const v = view(d, u),
      board = v.boards.find((b) => b.id === action.id);
    const project = v.projects.find(
      (p) => p.id === (board?.project || action.project),
    );
    const type = board?.type || action.type;
    const module =
      type === "SceneFlow"
        ? "flow"
        : ["Moodboard", "Cutroom"].includes(type)
          ? "writer"
          : "";
    if (module)
      check(
        project &&
          projectAccess(v, project, u, projectFlags(d, project.id))[module] ===
            "Edit",
        "Ask a project lead for edit access.",
        403,
      );
  }
  if (action.delivery?.task)
    check(
      job?.owner === u && job.due,
      "An assigned owner and due date are required.",
      403,
    );
  if (job && action.op === "review") {
    const v = view(d, u);
    if (action.status === "Submitted")
      check(job.owner === u, "Only the assignee can submit the delivery.", 403);
    else {
      check(
        assignedReviewer(v, job),
        "Only the assigned supervisor can review this delivery.",
        403,
      );
      // Use Portal's existing review history for a delegated supervisor.
      if (!v.rights.includes("approve")) {
        check(
          ["Approved", "Changes requested"].includes(action.status),
          "Choose a review decision.",
        );
        const copy = structuredClone(job),
          round = copy.deliveries?.at(-1);
        if (
          copy.review === "Approved" &&
          action.status === "Changes requested" &&
          round?.status === "Approved"
        ) {
          round.priorApproval = round.decision;
          copy.review = round.status = "Submitted";
        }
        reviewTask(copy, v.files, action, u, true, true, Date.now());
        Object.assign(job, copy);
        delete job.studioReview;
        d.contentRev = ++d.rev;
        return;
      }
    }
  }
  if (job && ["task", "move", "review"].includes(action.op)) {
    const v = view(d, u);
    const error = workError(v, action);
    check(!error, error, 409);
  }
  const phase = job?.phase;
  const priorOwner = job?.owner;
  let plan;
  if (action.op === "task" && job?.studioId) {
    const v = view(d, u);
    const p = v.projects.find((p) => p.id === job.project);
    check(p && action.project === p.id, "Project unavailable.");
    const extras =
      action.studioAssignees ??
      (action.owner === job.owner ? job.studioAssignees : []);
    plan = assignment(
      p.participants,
      action.owner,
      extras,
      action.studioSupervisor ?? job.studioSupervisor,
    );
    if (!v.rights.includes("manage")) {
      check(
        plan.owner === u &&
          (plan.studioSupervisor || "") === (job.studioSupervisor || "") &&
          canonical(plan.studioAssignees) ===
            canonical(job.studioAssignees ?? [job.owner]),
        "Only managers can reassign work.",
        403,
      );
    }
    // The demo's legacy validator expects one eligible member during an edit.
    // No placeholder owner is returned to either UI or committed to storage.
    action = { ...action, owner: plan.owner || job.owner || u };
  }
  if (action.op === "post") {
    if (action.studioCard) check(cardSource(action), "Invalid project card.");
    const discussion = action.studioDiscussion;
    if (action.studioTopics)
      check(
        Array.isArray(action.studioTopics) &&
          action.studioTopics.length &&
          action.studioTopics.every(
            (n) =>
              typeof n === "string" &&
              n &&
              n !== "Item only" &&
              !isTeamRoute(n),
          ),
        "Choose a project topic.",
      );
    if (discussion?.board)
      check(
        action.links?.some(
          (r) =>
            r.id === discussion.board &&
            ["Cutroom", "Moodboard", "SceneFlow"].includes(r.kind),
        ),
        "Source unavailable.",
      );
  }
  // An authorized supervisor may return an approved delivery for another round.
  const reopen =
    job?.review === "Approved" &&
    action.op === "review" &&
    action.status === "Changes requested";
  const last = job?.deliveries?.at(-1);
  if (reopen) {
    const v = view(d, u),
      p = v.projects.find((p) => p.id === job.project);
    check(
      p &&
        last?.status === "Approved" &&
        (job.studioSupervisor === u || p.approvers.includes(u)) &&
        job.phase !== p.done,
      "Choose an approved delivery you supervise.",
      403,
    );
    check(action.note?.trim(), "Explain what needs changing.");
    last.priorApproval = last.decision;
    job.review = last.status = "Submitted";
  }
  if (
    action.op === "post" &&
    action.project?.startsWith("dm:") &&
    directoryPost(d, view(d, u), action)
  ) {
    (d.browserDeliveries ??= {})["post/" + key] = fingerprint(action);
    return;
  }
  const result = apply(d, u, action);
  if (job && job.phase !== phase) {
    const p = d.projects.find((p) => p.id === job.project);
    if (job.phase === p?.done) {
      job.completedAt = Date.now();
      job.finalAssignees = [
        ...new Set([job.owner, ...(job.studioAssignees || [])].filter(Boolean)),
      ];
    } else if (phase === p?.done) {
      delete job.completedAt;
      delete job.finalAssignees;
    }
  }
  if (plan) applyAssignment(job, plan, priorOwner);
  if (job && (job.phase !== phase || job.review || action.op === "review"))
    delete job.studioReview;
  if (action.op === "post") {
    const post = d.posts.at(-1);
    if (action.studioCard) post.studioCard = action.studioCard;
    if (action.studioDiscussion)
      post.studioDiscussion = action.studioDiscussion;
    if (action.studioReference) {
      const selection = sourceFor(
        studioContext(d, u, { project: post.folder }),
        action.studioReference,
      );
      check(
        selection && post.links.some((r) => r.id === selection.source.board),
        "Source unavailable.",
      );
      post.studioSource = selection.source;
    }
    if (action.studioTopics) post.studioTopics = action.studioTopics;
    (d.browserDeliveries ??= {})["post/" + key] = fingerprint(action);
  }
  return result;
}

function deskView(c, raw) {
  const data = structuredClone(raw.data);
  const config = data.suite[c.scope];
  Object.assign(config, projectFlags(c.d, c.p.id));
  for (const m of c.members) {
    const { writer, flow } = projectAccess(c.v, c.p, m.id, {});
    config.roles[m.name] = { writer, flow };
  }
  data.portal.browserDemo = true;
  if (currentAccess(c).writer !== "Off")
    data.messages.push(
      ...structuredClone(c.d.studio?.desks?.[c.p.id]?.itemMessages || []),
    );
  const members = byId(c.members);
  const settings = c.d.studio?.desks?.[c.p.id]?.channelSettings;
  if (settings) data.channelSettings = structuredClone(settings);
  const name = (id) => members.get(id)?.name || "";
  const jobs = new Map(
    c.v.tasks
      .filter((t) => t.project === c.p.id)
      .map((t) => [t.studioId || t.id, t]),
  );
  for (const row of data.tasks) {
    const job = jobs.get(row.id);
    if (!job) continue;
    for (const field of ["postChannels", "receiveChannels"]) {
      const routes = job.studioRoutes?.[field];
      if (routes)
        row[field] = routes.map((n) =>
          n.startsWith("Project · ") ? "Project · " + c.p.name : n,
        );
    }
    if (Object.hasOwn(job, "studioSupervisor"))
      row.supervisor = name(job.studioSupervisor);
    if (job.studioAssignees)
      row.assignees = job.studioAssignees.map(name).filter(Boolean);
    if (
      job.studioReview === "Submitted" &&
      !job.review &&
      job.phase !== c.p.done
    )
      row.status = "Submitted";
    if (job.review === "Changes requested" && job.phase !== c.p.done)
      row.status = "Returned";
  }
  const aliases = c.d.studio?.desks?.[c.p.id]?.messages || {};
  const alias = (id) => aliases[id]?.key || id;
  const posts = new Map(
    c.v.posts
      .filter(
        (p) => !p.restricted && (p.project === c.p.id || aliases[p.id]?.direct),
      )
      .map((p) => [alias(p.id), p]),
  );
  for (const row of data.messages) {
    const post = posts.get(row.id);
    if (!post) continue;
    row.portalPostId = post.id;
    if (post.parent) row.parent = row.reply = alias(post.parent);
    if (post.studioTopics?.length) {
      row.channel = post.studioTopics[0];
      row.postChannels = post.studioTopics;
    }
  }
  return { data, revision: raw.revision };
}

function taskPlan(c, row, prior) {
  function identify(name) {
    if (!name) return "";
    const matches = c.members.filter((m) => m.name === name);
    check(matches.length === 1, "Choose a unique project member.");
    return matches[0].id;
  }
  const changed = prior && prior.owner !== row.owner;
  const list =
    changed && canonical(prior.assignees) === canonical(row.assignees)
      ? []
      : row.assignees || [];
  const plan = assignment(
    c.p.participants,
    identify(row.owner),
    list.map(identify),
    identify(
      row.supervisor ??
        prior?.supervisor ??
        c.members.find((m) => m.id === c.p.approvers[0])?.name,
    ),
  );
  if (!c.manager) {
    check(
      prior
        ? row.supervisor === prior.supervisor
        : !row.supervisor ||
            row.supervisor ===
              c.members.find((m) => m.id === c.p.approvers[0])?.name,
      "Only managers can set a supervisor.",
      403,
    );
    const previous = prior?.assignees || [];
    check(
      plan.studioAssignees.every(
        (id) =>
          id === c.u ||
          previous.includes(c.members.find((m) => m.id === id)?.name),
      ),
      "Only managers can reassign work.",
      403,
    );
  }
  return plan;
}

function sourceFor(c, origin) {
  const id = origin.writerDocument || origin.portalBoard || c[origin.kind]?.id;
  const board = c.v.boards.find((b) => b.project === c.p.id && b.id === id);
  if (!id && !origin.portalBoard) return;
  check(
    board &&
      (origin.kind === "writer"
        ? ["Moodboard", "Cutroom"].includes(board.type)
        : origin.kind === "flow" && board.type === "SceneFlow"),
    "Source board unavailable.",
  );
  const link = origin.link || origin.id || origin.assetKey;
  const source = {
    board: id,
    item: link,
    asset: origin.assetKey,
    title: origin.name,
    requestedStatus: origin.requestedStatus,
  };
  if (origin.unavailable) return { source: { ...source, unavailable: true } };
  const ref = { kind: board.type, id };
  if (board.type === "Moodboard") {
    const card =
      origin.card ||
      (origin.id?.startsWith("boardCard/") ? origin.id.split("/").at(-1) : "");
    source.route = [
      "Moodboard",
      c.p.id,
      id,
      cardSelection({ ...origin, card, tab: origin.board }),
    ];
    const image =
      board.images?.find((r) => r.image === card) ||
      board.images?.find((r) => r.image === origin.imageId);
    if (image) ref.image = image.image;
  } else {
    const selection = Object.fromEntries(
      [
        "mode",
        "at",
        "shot",
        "panel",
        "board",
        "card",
        "folder",
        "image",
        "boardMode",
        "name",
        "shared36",
        "anchor",
      ]
        .filter((k) => origin[k] != null)
        .map((k) => [k, origin[k]]),
    );
    if (origin.assetKey) selection.item = origin.assetKey;
    if (origin.rangeEnd > origin.rangeStart)
      Object.assign(selection, {
        from: origin.rangeStart,
        to: origin.rangeEnd,
      });
    if (board.type === "SceneFlow") {
      const note = board.notes?.find((n) => n.feedback === origin.id);
      const shot = board.shots?.find((s) => s.clip === (origin.clipId || link));
      if (note) ref.feedback = note.feedback;
      else if (shot) {
        const at = origin.at ?? origin.time ?? shot.start;
        if (at >= shot.start && at < shot.start + shot.length)
          Object.assign(ref, { clip: shot.clip, at });
      }
      if (origin.time != null) selection.at = origin.time;
    } else {
      const scene =
        origin.anchor || origin.anchors?.[0] || link?.replace(/^scene\//, "");
      if (board.scenes?.some((s) => s.id === scene)) ref.scene = scene;
    }
    source.route = studioRoute({
      ...selection,
      project: c.p.id,
      module: origin.kind,
      [origin.kind === "writer" ? "script" : "flow"]: id,
      source: link || "",
    });
  }
  return { source, ref: resolveReference(c.v, c.p.id, ref) };
}

function prepareDesk(c, payload, raw, before) {
  check(
    payload.revision === raw.revision,
    "Reopen the workspace to see the latest changes.",
    409,
  );
  const data = payload.data;
  const original = byId(raw.data.tasks);
  const previous = byId(before.data.tasks);
  const plans = new Map();
  data.tasks = data.tasks.map((row) => {
    const prior = previous.get(row.id);
    if (row.id === c.p.id) return row;
    if (canonical(row) === canonical(prior)) return original.get(row.id);
    const job = c.v.tasks.find(
      (t) => t.project === c.p.id && (t.studioId || t.id) === row.id,
    );
    check(
      !job || c.manager || job.owner === c.u,
      "Only managers can reassign work.",
      403,
    );
    if (
      (row.status === "Complete" || row.stage === c.p.done) &&
      prior?.status !== "Complete"
    ) {
      check(
        !data.tasks.some(
          (child) => child.parent === row.id && child.status !== "Complete",
        ),
        childrenOpen,
        409,
      );
      check(false, "Finalize approved work in Portal.", 409);
    }
    const plan = taskPlan(c, row, prior);
    const routes = {};
    for (const field of ["postChannels", "receiveChannels"]) {
      if (!Object.hasOwn(row, field)) continue;
      check(
        Array.isArray(row[field]) &&
          row[field].every(
            (s) => typeof s === "string" && s.trim() && s !== "Item only",
          ),
        "Invalid task route.",
      );
      routes[field] = [...new Set(row[field])];
    }
    if (Object.keys(routes).length || job?.studioRoutes)
      plan.studioRoutes = routes;
    const origin = row.origin || row.portalSource;
    check(
      !origin || origin.status !== "draft",
      "Draft feedback stays in SceneFlow.",
    );
    check(
      !job?.review || row.status === prior.status,
      "Use Portal review controls for this delivery.",
      409,
    );
    check(
      row.status !== "Approved" || prior?.status === "Approved",
      "Approve this delivery in Portal.",
      409,
    );
    const target = origin && sourceFor(c, origin);
    const refs = job ? c.v.taskReferences[job.id] || [] : [];
    plans.set(row.id, {
      plan,
      row,
      target,
      refs,
      priorOwner: job?.owner,
      priorKey: job?.studioSource?.referenceKey,
    });
    const next = {
      ...row,
      owner: c.members.find((m) => m.id === plan.owner)?.name || "",
    };
    // Returning a submitted task to work must also leave a Submitted phase.
    if (
      prior?.status === "Submitted" &&
      row.status === "In progress" &&
      job?.phase.toLowerCase() === "submitted" &&
      next.stage === job.phase
    )
      next.stage =
        c.p.phases.find((s) => s !== job.phase && s !== c.p.done) || next.stage;
    return next;
  });
  return plans;
}

function finishDesk(c, plans) {
  const desk = c.d.studio.desks[c.p.id];
  for (const job of c.d.tasks) {
    if (job.project !== c.p.id) continue;
    const update = plans.get(job.studioId || job.id);
    if (!update) continue;
    const { row, plan, target, refs } = update;
    applyAssignment(job, plan, update.priorOwner);
    if (row.status === "Submitted" && !job.review && job.phase !== c.p.done)
      job.studioReview = "Submitted";
    else delete job.studioReview;
    if (!target) {
      if (!row.origin && !row.portalSource) delete job.studioSource;
      continue;
    }
    const stored = desk.jobs[job.id];
    const field = row.origin ? "origin" : "portalSource";
    stored[field] = {
      ...row[field],
      scope: c.scope,
      portalBoard: target.source.board,
    };
    job.studioSource = target.source;
    const ref = target.ref;
    if (ref) job.studioSource.referenceKey = refKey(ref);
    // A recut of the same take moves its generated link in place. Keep
    // manual frame pins and older takes as separate historical references.
    const prior = refs.filter(
      (r) =>
        !(
          ref &&
          ((r.feedback && r.feedback === ref.feedback) ||
            (!r.feedback &&
              r.clip &&
              r.clip === ref.clip &&
              refKey(r) === update.priorKey)) &&
          r.id === ref.id &&
          r.file === ref.file &&
          r.version === ref.version
        ),
    );
    if (ref && !prior.some((r) => refKey(r) === refKey(ref))) prior.push(ref);
    check(prior.length <= 40, "Too many task references.");
    (c.d.taskReferences ??= {})[job.id] = prior;
  }
}

// Validate the immutable message identity before the legacy adapter can treat
// a missing task, reply or channel as a top-level project post.
function delivery(c, input, rows, tasks) {
  const key = JSON.stringify([c.p.id, input.id]);
  const hash = fingerprint({
    actor: c.u,
    message: { ...input, time: undefined },
  });
  const seen = c.d.browserDeliveries?.[key];
  if (seen) {
    check(seen === hash, conflict, 409);
    return { retry: true };
  }
  check(
    !rows.some((m) => m.id === input.id || m.portalPostId === input.id) &&
      !Object.values(c.d.studio?.desks?.[c.p.id]?.messages || {}).some(
        (m) => m.key === input.id,
      ),
    conflict,
    409,
  );
  const m = prepareMessage(input, rows, tasks);
  check(
    ![m.channel, ...(m.postChannels || [])].some(isTeamRoute),
    "Choose the team conversation before sending.",
  );
  check(
    !m.direct || !m.task || m.task === c.p.id,
    "Keep private messages separate from project tasks.",
  );
  check(m.reference?.status !== "draft", "Draft feedback cannot be shared.");
  if (m.reference?.portalBoard) sourceFor(c, m.reference);
  for (const media of [m.media, ...(m.photos || [])].filter(Boolean))
    check(c.media.has(media.url), "Attachment unavailable.");
  return { key, hash, m };
}

export function browserStudio(c, api, q, write, payload) {
  if (["module", "ensure", "copy"].includes(api) && q.kind) {
    const level = currentAccess(c)[q.kind];
    check(level && level !== "Off", "Module inactive.", 403);
    if (write && api !== "ensure")
      check(level === "Edit", "Ask a project lead for edit access.", 403);
  }
  if (!["state", "message"].includes(api))
    return studioCommand(c, api, q, write, payload);
  const raw = studioDesk(c);
  const before = deskView(c, raw);
  if (!write) {
    check(api === "state", "Choose a workspace.");
    return before;
  }
  const save = api === "state";
  const switches = save && payload.data.suite?.[c.scope];
  const plans = save && prepareDesk(c, payload, raw, before);
  const rows = [...before.data.messages];
  const tasks = save ? payload.data.tasks : before.data.tasks;
  const deliveries = [];
  const existing = byId(rows);
  for (const input of save ? payload.data.messages : [payload]) {
    if (save && existing.has(input.id)) {
      // Loaded rows acquire view-only metadata such as labels and card links.
      // Those decorations must not mask a collision on a sent message's body.
      const prior = existing.get(input.id);
      check(
        (input.text || "").trim() === (prior.text || "").trim() &&
          (input.task || c.p.id) === prior.task &&
          canonical(input.direct || []) === canonical(prior.direct || []) &&
          (input.reply || input.parent || input.replyTo || "") ===
            (prior.reply || prior.parent || prior.replyTo || ""),
        conflict,
        409,
      );
      continue;
    }
    const entry = delivery(c, input, rows, tasks);
    if (entry.retry) continue;
    rows.push(entry.m);
    deliveries.push(entry);
  }
  // A channel-free item message is never put through the project-post path.
  const routed = deliveries.filter((e) => e.m.channel !== "Item only");
  if (save) {
    payload.data.messages = routed.map((e) => e.m);
    studioCommand(c, api, q, true, payload);
    finishDesk(c, plans);
    if (switches) setEnabled(c, switches);
    if (payload.data.channelSettings) {
      const labels = Object.entries(payload.data.channelSettings).filter(
        ([id, item]) =>
          id.startsWith("channel/") && typeof item?.label === "string",
      );
      c.d.studio.desks[c.p.id].channelSettings = Object.fromEntries(
        labels.map(([id, item]) => [
          id,
          { label: item.label, owner: item.owner },
        ]),
      );
    }
  } else if (routed.length) studioCommand(c, api, q, true, routed[0].m);
  for (const { key, hash, m } of deliveries) {
    if (m.channel === "Item only") {
      check(
        currentAccess(c).writer === "Edit" &&
          m.reference?.scope === c.scope &&
          m.reference?.portalBoard &&
          !m.direct &&
          !m.postChannels?.length &&
          m.text?.trim(),
        "Choose a writable asset in this project.",
        403,
      );
      const job = c.d.tasks.find(
        (t) => t.project === c.p.id && (t.studioId || t.id) === m.task,
      );
      const items = (deskBucket(c.d, c.p.id).itemMessages ??= []);
      items.push({
        ...m,
        postChannels: [],
        task: m.task || c.p.id,
        taskId: job?.id,
        by: before.data.portal.actor,
        project: c.p.id,
        author: c.u,
        at: Date.now(),
        studioSource: sourceFor(c, m.reference).source,
      });
      (c.d.browserDeliveries ??= {})[key] = hash;
      c.d.rev++;
      continue;
    }
    const aliases = c.d.studio.desks[c.p.id].messages;
    const postId = Object.keys(aliases).find((id) => aliases[id].key === m.id);
    check(postId, "Write a message or add an attachment.");
    (c.d.browserDeliveries ??= {})[key] = hash;
    const target = m.reference && sourceFor(c, m.reference);
    if (target?.source.route) {
      const post = c.d.posts.find((p) => p.id === postId);
      post.studioSource = { ...target.source, label: target.source.route[0] };
    }
  }
  const next = studioContext(c.d, c.u, q);
  const state = studioDesk(next);
  return save ? { revision: state.revision } : deskView(next, state);
}
