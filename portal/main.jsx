import { transfer, downloadSmallFile } from "./transfers.mjs";
import {frontendView, switchModule, releaseOwnFeedback} from "./frontend-projection.mjs";
import {workError} from "./frontend-rules.mjs";
import React, { useEffect, useState, useRef, useLayoutEffect } from "react";
import { conversationList, sortOptions, savedMessageSort } from "./conversation-list.mjs";
import { createRoot } from "react-dom/client";
import {
  Reply,
  Folder,
  FolderOpen,
  Search,
  PanelLeft,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Plus,
  MoreHorizontal,
  Star,
  Users,
  ContactRound,
  SlidersHorizontal,
  LayoutGrid,
  List,
  ArrowUpRight,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  CalendarDays,
  MessageSquare,
  Columns3,
  Bell,
  Settings,
  Images,
  Clapperboard,
  Clock3,
  CircleCheck,
  CheckCheck,
  Upload,
  Download,
  X,
  File,
  Play,
  Link2,
  UserRound,
  CheckSquare,
  Menu,
  Copy,
  MessageCircle,
  FolderPlus,
  Clock,
  Palette,
  ClipboardList,
  ChevronsUpDown,
  Trash2,
} from "lucide-react";
import { day } from "./business-date.mjs";
import { current, destinations, messageLinks } from "./model.mjs";
import { messageTitle } from "./message-preview.mjs";
import { messageTaskKey, messageTaskFields } from "./message-task.mjs";
import { updates as signals, suggestions } from "./updates.mjs";
import { searchPortal } from "./search.mjs";
import {
  begins,
  ends,
  intersects,
  addDays,
  shiftDate,
  weeksFor,
  schedule,
} from "./calendar.mjs";
import "./style.css";
import {
  ctx,
  use,
  id,
  me,
  manager,
  people,
  installDirectory,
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
  MemberLink,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import { taskStatus } from "./task-status.mjs";
import { MessageBody, Composer } from "./conversation";
import {
  taskRoute,
  commentIsForMe,
  pendingExtension,
  deliveries,
} from "./task-work.mjs";
import { nextActor } from "./requests.mjs";
import { TaskPage, TaskSignals, DeliveryForm, ExtensionForm } from "./tasks";
import { Reports, NewRequest } from "./reports";
import {
  AccountPage,
  PortalEntry,
  Logout,
  SecurityForm,
  accountExpired,
} from "./account";
import { ProjectPages, Notices, Alerts, Notifications } from "./project-pages";
import { Admin, ConfirmAdmin } from "./admin";
import { ProjectOptions, ProjectAccess } from "./project-access";
import { canEditProjectAccess } from "./project-access.mjs";
import { ShieldCheck, BookOpen } from "lucide-react";
import {
  CreativeIcon,
  LinkedEditor,
  ProjectLinks,
  ProjectDiscussion,
  ReferencePicker,
} from "./creative-pages";
import { boardRoute } from "./space-directory";
import { savedTool, moduleLabel } from "./module-model.mjs";
import { tools } from "./creative-links.mjs";
import { ProjectLibrary } from "./production";
import { canLinkAsset, filePlaces } from "./production.mjs";
import { CanvasTasks, SourceButton } from "./creative-pages";
import { PictureButton, PictureEditor } from "./picture";
import { SpaceIdentity, ShiftForm, Expenses } from "./space-office";
import { SpacePage, Slot, linkedPanels, DivisionsPage } from "./spaces";
import {
  scopeData,
  archived,
  unplanned,
  leafTasks,
  ProjectSetup,
  TaskPane,
} from "./space-shared";
import { NewProject } from "./project-create";
import { EntryForm } from "./space-directory";
import { TeamForm } from "./space-people";
import { Planner } from "./space-production";
import { ProjectPanels } from "./project-panels";
import { storyPage } from "./studio/pages";
import { pictureTasks } from "./picture.mjs";
import { SyncPanel, ReaderForm } from "./reader-panel";
import { Wallet } from "lucide-react";
import { Accounts, EditProfile, JournalForm } from "./staff";
import { MessageTools, ThreadOptions, messageMatches, useModuleThreads } from "./message-tools";
import {
  Database,
  LibraryBig,
  FileInput,
  ListPlus,
  MessageSquarePlus,
} from "lucide-react";
import {
  MyWeek,
  MyPerformance,
  WorkspaceActions,
  ScoreForm,
} from "./dashboard";
import { ProjectLocation, OpenBoard } from "./project-navigation";
import {
  canSupervise,
  deskRedirect, studioIndex, studioFor,
  projectTrail,
} from "./workspace-navigation.mjs";
import { TaskPicker } from "./task-picker";
import { assignedTo, studioAssignments, taskView, supervisorKeys } from "./task-views.mjs";
import { ReviewRequest } from "./qboard-flow";
import { WorkspaceData } from "./qboard-workspace";
import { responsible, alertsFor } from "./qboard-model.mjs";
import {
  Resources,
  BoardEdit,
  CardEdit,
  ResourceDestination,
} from "./resource-desk";
import {
  useDesk,
  Find,
  DeskPreferences,
  DeskUndo,
  phaseChange,
} from "./desk-local";
import { useCalendarTools, Marker, Reschedule } from "./calendar-tools";
import { TaskImport } from "./task-import";
import {
  TaskSheet,
  Capture,
  UnassignedDrafts,
  PlanTask,
  ChangeRequest,
} from "./task-sheet";
import { validDay } from "./task-work.mjs";
import { CanvasList, NewCanvas, useCanvasCatalog } from "./canvas-pages";
import { StudioNav, StudioCollection, NewModule, ModuleDetails } from "./modules";
import {
  useModuleCatalog,
  ModuleStudio,
  mountLocalEditor,
} from "./module-store";
import "./type/install";
import "./workspace.css";
import "./appearance.css";
import { Assistant, AskButton } from "./assistant";
import { accessKey } from "./ai-model.mjs";
import "./assistant.css";
import { Members } from "./members";
const sections = {
  Resources: LibraryBig,
  Accounts: Wallet,
  Admin: ShieldCheck,
  Projects: Folder,
  "My tasks": CircleCheck,
  Taskboard: Columns3,
  Messages: MessageSquare,
  Calendar: CalendarDays,
  Moodboard: Palette,
  Cutroom: BookOpen,
  Storyboard: Columns3,
  SceneFlow: Clapperboard,
  Members: ContactRound,
  Divisions: Users,
  Attendance: Clock3,
  Reports: ClipboardList,
  Settings: Settings,
  Profile: UserRound,
};
const groups = [
  [
    "Workspace",
    "My tasks",
    "Projects",
    "Taskboard",
    "Messages",
    "Calendar",
    "Resources",
  ],
  ["Tools"],
  ["Studio", "Members", "Divisions", "Attendance", "Reports"],
];
function closeBoard(fallback) {
  if (history.state?.boardOrigin) history.back();
  else {
    const [, tool, project] = location.hash.split("/");
    location.replace(
      "#/" +
        (project && ["Moodboard", "Cutroom", "Storyboard", "SceneFlow", "Canvas"].includes(tool)
          ? (tool === "Canvas" ? "Canvas" : studioFor(tool)) + "/p:" + project
          : fallback),
    );
  }
}
function decodePath(path) {
  try {
    return decodeURI(path);
  } catch {
    return "Projects";
  }
}
export function App({ remote }) {
  const [snapshot, setD] = useState(),
    [route, setRoute] = useState(location.hash || (process.env.KHP_AUTH ? "#/Projects" : "")),
    [modal, show] = useState(null),
    [toast, say] = useState(""),
    [mobile, setMobile] = useState(false),
    [shrink, collapse] = useState(false),
    [offline, setOffline] = useState(false),
    [busy, setBusy] = useState(false),
    [now, tick] = useState(Date.now());
  const d = process.env.KHP_AUTH ? snapshot : useCanvasCatalog(snapshot, route);
  const active = useRef(null);
  const currentRoute = useRef(route);
  currentRoute.current = route;
  const [failure, fail] = useState("");
  const [live, invalidateLive] = useState(0);
  const locking = useRef(false);
  const desk = process.env.KHP_AUTH ? remote.useDesk(say, d, send, busy) : useDesk(say, d);
  const modules = process.env.KHP_AUTH ? remote.modules(d, send) : useModuleCatalog(d);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!process.env.KHP_AUTH) return;
    // The bell must update at the chosen Dhaka minute even on a quiet page.
    let timer;
    const refreshTime = () => {
      clearTimeout(timer);
      tick(Date.now());
      timer = setTimeout(refreshTime, 60000 - Date.now() % 60000 + 20);
    };
    refreshTime();
    document.addEventListener("visibilitychange", refreshTime);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshTime);
    };
  }, []);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!mobile) return;
    const trigger = document.activeElement;
    const menu = menuRef.current;
    (
      menu?.querySelector('[aria-current="page"]') ||
      menu?.querySelector(".navitem")
    )?.focus();
    function wrap(event) {
      if (event.key !== "Tab" || !menu) return;
      const items = Array.from(menu.querySelectorAll("button:not(:disabled)"));
      const first = items[0],
        last = items.at(-1);
      if (
        (event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    document.addEventListener("keydown", wrap);
    return () => {
      document.removeEventListener("keydown", wrap);
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, [mobile]);
  React.useLayoutEffect(() => {
    if (!d || modal || mobile) return;
    // Move focus as the route commits. A later animation frame could steal it
    // from a link or field the user has already started interacting with.
    const main = document.querySelector("main");
    if (main && !main.contains(document.activeElement))
      main.focus({ preventScroll: true });
  }, [route]);
  // Per-tab navigation state. Keep conversations independent of the active thread.
  const chatList = useRef({ top: 0, query: "", selected: "" });
  const [inboxVisit, refreshInbox] = useState(0);
  const lookup = usePortalSearch(d, go, remote, say, active);
  const assistant = useRef(null);
  const raw = decodePath(route.replace(/^#\/?/, ""))
    .split("/")
    .map((x, i) => (i === 1 ? x?.replace(/^([pd])%3A/i, "$1:") : x) || undefined);
  const redirect = deskRedirect(raw[0], raw[1], raw[2], id);
  const canonical = redirect
    ? "#/" + redirect.map(encodeURIComponent).join("/")
    : "";
  useEffect(() => {
    if (canonical && location.hash !== canonical) {
      history.replaceState(history.state, "", canonical);
      setRoute(canonical);
    }
  }, [canonical, route]);
  const [
    requested = process.env.KHP_AUTH ? "Projects" : "My tasks",
    routeId = "",
    tab = "Overview",
    sub = "",
    anchor = "",
  ] = redirect || raw;
  const page = requested === "Teams" ? "Divisions" : requested;
  const pid = routeId;
  const update = (data) => {
    const next = process.env.KHP_AUTH ? data : frontendView(data);
    setD((old) => (!old || next.rev >= old.rev ? next : old));
  };
  useEffect(() => {
    if (process.env.KHP_AUTH) {
      const request = new AbortController();
      const { signal } = request;
      active.current = request;
      fail("");
      remote.read(route, signal, chatList.current.selected).then(data => {
        if (signal.aborted) return;
        update(data);
        setOffline(false);
        tick(Date.now());
      }).catch(error => {
        if (signal.aborted) return;
        setD(null);
        fail(remote.problem(error));
      });
      return () => request.abort();
    } else {
    async function sync() {
      try {
        let r = await fetch(endpoint + "&rev=" + (d?.rev || 0));
        if (r.status === 401) return accountExpired();
        if (!r.ok) throw Error();
        const latest=r.status!==204?await r.json():null;
        if(latest)update(latest);
        void releaseOwnFeedback(latest?frontendView(latest):d,endpoint,fetch);
        setOffline(false);
      } catch {
        setOffline(true);
      } finally {
        tick(Date.now());
      }
    }
    sync();
    const timer = setInterval(sync, 4000);
    return () => clearInterval(timer);
    }
  }, [process.env.KHP_AUTH ? route : d?.rev, attempt]);
  useEffect(() => {
    if (!process.env.KHP_AUTH) return;
    return remote.listen(() => invalidateLive(x => x + 1));
  }, [remote]);
  useEffect(() => {
    if (!process.env.KHP_AUTH || !live || !snapshot || snapshot.route !== route) return;
    const controller = new AbortController();
    remote.chat(snapshot, controller.signal).then(({patch,changes}) => {
      if (!controller.signal.aborted)
        setD(old => old?.route === route ? { ...remote.withLinks(old,changes), ...patch } : old);
    }).catch(() => {
      if (!controller.signal.aborted) setOffline(true);
    });
    return () => controller.abort();
  }, [live, route]);
  const currentTask = process.env.KHP_AUTH && page === "Projects" && tab === "Task" &&
    snapshot?.route === route && snapshot.tasks.find(row => row.id === sub && row.project === pid);
  useEffect(() => {
    if (!currentTask || modal || busy) return;
    // A task change doesn't always create a chat notice. Check only the visible
    // record, and never replace the base version under an open decision form.
    const controller = new AbortController();
    const {signal} = controller;
    let timer, reading = false;
    async function read() {
      if (signal.aborted || reading || document.hidden) return;
      clearTimeout(timer);
      reading = true;
      try {
        const change = await remote.taskUpdate(snapshot, currentTask, signal);
        if (signal.aborted || !change || locking.current) return;
        setD(data => {
          if (data?.route !== route || !data.tasks.includes(currentTask)) return data;
          data = remote.withLinks(data,change.changes);
          const files = change.files.length ? [
            ...data.files.filter(file => !change.files.some(next => next.id === file.id)), ...change.files,
          ] : data.files;
          return { ...data, files, comments: change.comments,
            workspace:remote.projectPlans(data.workspace,[change.task]),
            production:{...data.production,[change.task.project]:{
              ...data.production[change.task.project],jobs:{...data.production[change.task.project].jobs,
                [change.task.id]:{parent:change.task.parent}}}},
            taskReferences: {...data.taskReferences, [sub]:change.references},
            tasks: data.tasks.map(t => t === currentTask ? change.task : t) };
        });
      } catch (error) {
        if (!signal.aborted && [403, 404].includes(error.status)) {
          controller.abort();
          retry(n => n + 1);
        }
      } finally {
        reading = false;
        if (!signal.aborted) timer = setTimeout(read, 4000);
      }
    }
    timer = setTimeout(read, 4000);
    document.addEventListener("visibilitychange", read);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [currentTask, route, modal, busy, attempt]);
  useEffect(() => {
    const change = () => {
      if (process.env.KHP_AUTH && !remote.canNavigate(location.hash || "#/Projects")) {
        history.replaceState(history.state, "", currentRoute.current);
        return;
      }
      setRoute(location.hash || (process.env.KHP_AUTH ? "#/Projects" : ""));
      show(null);
      setMobile(false);
      const switchingPanel =
        document.activeElement?.closest(".personalInsights > .tabs") &&
        decodePath(location.hash).startsWith("#/My tasks");
      const top = history.state?.top || 0;
      requestAnimationFrame(() => {
        if (!switchingPanel) document.querySelector("main")?.scrollTo(0, top);
        const lanes = history.state?.lanePositions;
        if (lanes)
          document
            .querySelectorAll(".lanes")
            .forEach((el, i) => (el.scrollLeft = lanes[i] || 0));
      });
    };
    const keys = (e) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector("dialog.captureMedia[open]")
      ) {
        show(null);
        setMobile(false);
      }
    };
    const editorClosed = async (event) => {
      if (
        event.origin !== location.origin ||
        event.source !== document.querySelector(".khEditor")?.contentWindow ||
        event.data !== "khp:close"
      )
        return;
      closeBoard(location.hash.split("/")[1] || "Projects");
      try {
        const r = await fetch(endpoint);
        if (r.ok) update(await r.json());
      } catch {
        setOffline(true);
      }
    };
    if (!process.env.KHP_AUTH) window.addEventListener("message", editorClosed);
    window.addEventListener("hashchange", change);
    window.addEventListener("keydown", keys);
    return () => {
      if (!process.env.KHP_AUTH) window.removeEventListener("message", editorClosed);
      window.removeEventListener("hashchange", change);
      window.removeEventListener("keydown", keys);
    };
  }, []);
  useEffect(() => {
    document.title = page + " · KHP PORTAL v0.1alpha";
  }, [page]);
  useEffect(() => {
    if (
      d && (!process.env.KHP_AUTH || d.route === route) &&
      page === "Projects" &&
      pid &&
      pick(d.projects, pid) &&
      d.prefs.recent?.[0] !== pid
    ) {
      send({
        op: "prefs",
        value: { recent: unique([pid, ...(d.prefs.recent || [])]).slice(0, 3) },
      });
    }
  }, [page, pid, !!d, d?.route]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => say(""), 3700);
      return () => clearTimeout(t);
    }
  }, [toast]);
  function go(...parts) {
    if (parts[0] === "Moodboard" && d?.boards.find(b=>b.id===parts[2] && b.project===parts[1])?.canvas) parts[0]="Canvas";
    const [destination, project, item] = parts;
    const next = "#/" + parts.join("/");
    if (process.env.KHP_AUTH && !remote.canNavigate(next)) return;
    if (page === "Notifications" && destination === "Notifications") {
      history.replaceState({ ...history.state, view: {}, top: 0 }, "");
      refreshInbox((n) => n + 1);
      document.querySelector("main")?.scrollTo(0, 0);
    }
    const focusBoard = destination === "Taskboard" && project;
    const editor =
      (tools.includes(destination) || destination === "Storyboard" || destination === "Canvas") &&
      !studioIndex(destination, project) && item;
    const record =
      (destination === "Projects" && item === "Task") ||
      (destination === "Reports" && project);
    if ((focusBoard || editor || record) && next !== location.hash) {
      const studioTools = ["Storyboard","Canvas", ...tools];
      const switching =
        (studioTools.includes(page) &&
          studioTools.includes(destination) &&
          tab &&
          tab !== "Overview" &&
          item &&
          pid === project) ||
        (focusBoard && page === "Taskboard" && pid) ||
        (tools.includes(destination) &&
          page === destination &&
          item &&
          item === tab &&
          pid === project);
      const boardOrigin = switching
        ? history.state?.boardOrigin
        : location.hash || "#/My%20tasks";
      if (!switching)
        history.replaceState(
          {
            ...history.state,
            top: document.querySelector("main")?.scrollTop || 0,
            lanePositions: Array.from(
              document.querySelectorAll(".lanes"),
              (el) => el.scrollLeft,
            ),
          },
          "",
        );
      history[switching ? "replaceState" : "pushState"](
        record
          ? {
              recordOrigin:
                tab === "Task"
                  ? "Task"
                  : page === "Projects" && pid
                    ? pick(d.projects, pid)?.name || "Projects"
                    : page,
            }
          : { boardOrigin },
        "",
        next,
      );
      setRoute(next);
      document.querySelector("main")?.scrollTo(0, 0);
    } else location.hash = next;
    show(null);
    setMobile(false);
  }
  function open(type, props = {}) {
    say("");
    if (type === "Members") {
      type = canEditProjectAccess(d, pick(d.projects, props.project))
        ? "Edit access"
        : "View access";
    }
    if (type === "Task details") {
      const task = pick(d.tasks, props.task);
      if (!task) return say("Task unavailable.");
      return go(...taskRoute(task, props.anchor));
    }
    show({ type, revision: d.contentRev, ...props });
  }
  async function send(
    a,
    message,
    blob,
    request = crypto.randomUUID(),
    onRejected,
    revision,
  ) {
    if (process.env.KHP_AUTH) {
      const quiet = a.op === "read" || (a.op === "prefs" && a.value?.recent);
      if (!quiet && locking.current) return false;
      if (!quiet) { locking.current = true; setBusy(true); }
      const signal = active.current?.signal;
      try {
        const result = await remote.command(d, a, { request, blob, signal });
        if (signal?.aborted || !result) return false;
        if (a.op === "previewUndo") {
          open("Review undo", { review: result.undoReview });
          return true;
        }
        if(a.op==="space" && ["group","removeGroup"].includes(a.action)){
          open("Review changes",{plan:result,returnDialog:{...modal,team:a.value}});
          return true;
        }
        if (a.op === "moduleSwitch" || a.op === "sheetShare" || (a.op==="space" && a.action==="share")) {
          open("Review changes",{plan:result});
          return true;
        }
        setD(previous => {
          if (previous?.route !== d.route) return previous;
          if (a.op === "read") return { ...previous, read: [...new Set([...previous.read, ...a.ids])] };
          if (a.op === "prefs" && a.value.recent)
            return { ...previous, prefs: { ...previous.prefs, recent: a.value.recent } };
          if (a.op === "prefs")
            return { ...previous, ...result, prefs: { ...previous.prefs, ...result.preferences.settings } };
          return { ...previous, ...result };
        });
        if (message) say(message);
        return { ...d, ...result };
      } catch (error) {
        if (signal?.aborted) return false;
        if ([403, 404].includes(error.status)) retry(n => n + 1);
        const reason = remote.problem(error);
        onRejected?.(reason);
        say(reason);
        return false;
      } finally {
        if (!quiet) { locking.current = false; setBusy(false); }
      }
    } else {
    const issue=workError(d,a,desk.local.plans);
    if(issue){say(issue);return false;}
    if(a.op==="moduleSwitch"&&!d.browserDemo){
      try{
        switchModule(d,a.project,a.flags);
        const r=await fetch(endpoint);
        if(!r.ok)throw Error("Reopen the project to refresh access.");
        const result=await r.json();
        update(result);say(message);return result;
      }catch(error){say(error.message);return false;}
    }
    const background = a.op === "read" || (a.op === "prefs" && a.value?.recent);
    if (!background) {
      if (locking.current) return false;
      locking.current = true;
      setBusy(true);
    }
    try {
      const header = {
        rev: revision || modal?.revision || d.contentRev,
        request,
        ...(blob ? a : {}),
      };
      const transport = blob && !d.browserDemo ? transfer : fetch;
      const r = await transport(endpoint, {
        method: "POST",
        headers: {
          "X-Portal-Action": encodeURIComponent(JSON.stringify(header)),
        },
        body: blob || JSON.stringify(a),
      });
      const data = await r.json();
      if (!r.ok) {
        if (r.status === 401) accountExpired();
        if (r.status >= 400 && r.status < 500) onRejected?.(data.error);
        say(data.error);
        return false;
      }
      setOffline(false);
      if (a.op === "organization" && a.preview) return data;
      desk.acceptProjection(data);
      update(data);
      if (message) say(message);
      return data;
    } catch {
      setOffline(true);
      say("Connection lost. Check the saved state before retrying.");
      return false;
    } finally {
      if (!background) {
        locking.current = false;
        setBusy(false);
      }
    }
    }
  }
  if (process.env.KHP_AUTH && failure)
    return <div className="loading" role="alert">{failure} <Btn onClick={() => retry(n => n + 1)}>Retry now</Btn>
      <Btn onClick={() => go("Projects")}>Projects</Btn><Btn onClick={remote.signOut}>Sign out</Btn></div>;
  if (!d || !desk.ready || (process.env.KHP_AUTH && d.route !== route))
    return (
      <div className="loading" role="status">
        {offline ? (
          <>
            Unable to reach KHP Portal. Retrying…{" "}
            <Btn onClick={() => retry((n) => n + 1)}>Retry now</Btn>
          </>
        ) : (
          "Opening KHP Portal…"
        )}
      </div>
    );
  installDirectory(d);
  const supervisor = canSupervise(d);
  const p = ["Members", "Divisions", "My tasks", "Admin", "Module"].includes(
      page,
    )
      ? undefined
      : pick(d.projects, pid),
    unread = d.posts.filter(
      (m) => m.author !== id && !d.read.includes(m.id) && commentIsForMe(d, m),
    );
  const mods = {
    Resources,
    Accounts: d.finance ? Accounts : Missing,
    Admin:
      d.admin || (supervisor && (!pid || pid === "Supervisor"))
        ? Admin
        : Missing,
    Projects: pid ? Project : Directory,
    Taskboard: Boards,
    "My tasks": Personal,
    Messages: Messages,
    Notifications,
    Calendar: Calendar,
    Moodboard: Missing,
    Canvas: studioIndex(page,pid) ? CanvasList : Missing,
    Cutroom: studioIndex(page, pid) ? StudioCollection : Missing,
    Storyboard: Missing,
    SceneFlow: studioIndex(page, pid) ? StudioCollection : Missing,
    Attendance: Attendance,
    Members,
    Divisions: Divisions,
    Reports: Reports,
    Profile: Profile,
    Settings: Profile,
    Preview: process.env.KHP_AUTH || d.deployed ? Missing : Lab,
  };
  const Screen =
    page === "Projects" && tab === "Task"
      ? TaskPage
      : !["Resources", "Cutroom", "SceneFlow"].includes(page) &&
          ["Discussion", "File"].includes(tab)
        ? RecordPage
        : mods[page] || Directory;
  const nav = (label) => {
    let Icon = sections[label] || Menu;
    const hasAlert =
      label === "Projects"
        ? feed.some(
            (x) =>
              x.project && !x.project.includes(":") && !d.read.includes(x.id),
          )
        : label === "More"
          ? feed.some((x) => x.request && !d.read.includes(x.id))
          : label === "My tasks"
            ? feed.some((x) => x.task && x.action && !d.read.includes(x.id))
            : false;
    const total =
      label === "Messages"
        ? (d.unreadTotal ?? unread.length)
        : label === "Reports"
          ? d.reports.filter((r) => nextActor(r) === id).length
          : label === "Admin" && manager
            ? d.tasks.filter(
                (t) =>
                  t.review === "Submitted" ||
                  (pendingExtension(t) && pendingExtension(t).by !== id),
              ).length
            : 0;
    return (
      <button
        key={label}
        onClick={() => (label === "More" ? setMobile(true) : go(label))}
        aria-current={page === label ? "page" : undefined}
        className={"navitem " + (page === label ? "selected" : "")}
        title={label}
        aria-label={
          shrink
            ? label + (total ? " " + total : hasAlert ? " Needs attention" : "")
            : undefined
        }
      >
        <Icon size={18} />
        <span>{label}</span>
        {total > 0 ? (
          <b className={label === "Messages" ? "unreadCount" : undefined}>
            {total}
          </b>
        ) : hasAlert ? (
          <i className="navPing" title="Needs attention" />
        ) : null}
      </button>
    );
  };
  const activeTool = page === "Storyboard" ? "SceneFlow" : page === "Canvas" ? "Moodboard" : page;
  const editorBoard =
    tools.includes(activeTool) &&
    p &&
    tab !== "Overview" &&
    (tab === "studio" && activeTool !== "Moodboard"
      ? d.boards.find((b) => b.type === activeTool && b.project === pid) || {
          id: "studio",
          project: pid,
          type: activeTool,
          name: p.name,
          items: [],
        }
      : d.boards.find(
          (b) => b.type === activeTool && b.project === pid && b.id === tab,
        ));
  const session = status(d, id),
    syncBehind = d.delayed || !!(d.syncDue && now >= d.syncDue),
    feed = process.env.KHP_AUTH ? remote.signals(d) : signals(d),
    attention =
      feed.filter((x) => !d.read.includes(x.id)).length +
      alertsFor(d, desk.local, now).length;
  return (
    <ctx.Provider
      value={{
        d,
        feed,
        assistant,
        remote,
        refresh: () => retry(n => n + 1),
        chatList,
        desk,
        modules,
        update,
        closeBoard,
        open,
        show,
        send,
        say,
        go,
        p,
        pid,
        page,
        tab,
        sub,
        anchor,
        modal,
        unread,
        offline,
        busy,
        now,
        toast,
      }}
    >
      <div
        className={
          editorBoard || page === "Module"
            ? "editorHost"
            : "app " +
              (shrink ? "narrow " : "") +
              (mobile ? "mobile " : "") +
              (d.prefs.compact ? "compact" : "")
        }
      >
        {page === "Module" ? (
          process.env.KHP_AUTH ? <remote.Editor key={route} id={pid} /> : <ModuleStudio key={pid + "/" + tab} />
        ) : editorBoard ? (
          process.env.KHP_AUTH ? <remote.Editor key={route} id={editorBoard.id} /> : <LinkedEditor key={route} board={editorBoard} />
        ) : (
          <>
            {mobile && (
              <button
                aria-label="Dismiss menu"
                className="scrim"
                onClick={() => setMobile(false)}
              />
            )}
            <aside ref={menuRef} aria-label="Portal navigation">
              <button
                className="brand"
                aria-label="KHP Portal · My tasks"
                onClick={() => go("My tasks")}
              >
                <strong>KHP Portal</strong>
                {!process.env.KHP_AUTH && d.browserDemo ? (
                  <span title="Sample data. Changes stay in this browser.">
                    Demo
                  </span>
                ) : (
                  desk.local.company && <span>{desk.local.company}</span>
                )}
              </button>
              <div className="navscroll">
                  {mobile && <AskButton mobile />}
                {groups.map(([k, ...items]) =>
                  k === "Tools" ? (
                    <StudioNav key={k} close={() => setMobile(false)} />
                  ) : (
                    <div className="group" key={k}>
                      <small>{k}</small>
                      {items.map(nav)}
                    </div>
                  ),
                )}
              </div>
              <div className="asidefoot">
                {d.finance && nav("Accounts")}
                {(d.admin || supervisor) && nav("Admin")}
                {nav("Settings")}
                <button
                  className="identity"
                  title="Profile"
                  onClick={() => go("Members", id)}
                >
                  <Avatar u={id} s={34} />
                  <span>
                    <strong>{me.name}</strong>
                    <small>{me.role}</small>
                  </span>
                  <ChevronsUpDown size={15} />
                </button>
              </div>
            </aside>
            <div className="workspace">
              <header>
                <div className="row crumb">
                  <button
                    aria-expanded={mobile || (!shrink && innerWidth > 850)}
                    className="ghost sidebtn"
                    aria-label="Toggle navigation"
                    onClick={() =>
                      innerWidth <= 850 ? setMobile(!mobile) : collapse(!shrink)
                    }
                  >
                    <PanelLeft size={16} />
                  </button>
                  <i />
                  <button onClick={() => go(page)}>{page}</button>
                  {page === "Members" && pid && people[pid]?.active && (pid === id || d.contacts.includes(pid)) && (
                    <><ChevronRight size={14} /><span>{name(pid)}</span></>
                  )}
                  {page === "Divisions" && pid && pick(d.teams, pid) && (
                    <>
                      <ChevronRight size={14} />
                      <button onClick={() => go(page, pid)}>
                        {pick(d.teams, pid).name}
                      </button>
                    </>
                  )}
                  {p &&
                    projectTrail(d.projects, p.id).map((dest) => (
                      <React.Fragment key={dest.id}>
                        <ChevronRight size={14} />
                        <button
                          title={"Open " + dest.name + " overview"}
                          onClick={() => go("Projects", dest.id)}
                        >
                          {dest.name}
                        </button>
                      </React.Fragment>
                    ))}
                </div>
                {lookup.field}
                <AskButton />
                {me.mode !== "Remote" && (
                  <button
                    className={
                      "shift " +
                      (session === "On shift" &&
                      !offline &&
                      (!syncBehind || workMode(d, id) === "WFH")
                        ? "live"
                        : "")
                    }
                    aria-label={
                      "Open attendance · " +
                      (offline
                        ? "Offline"
                        : syncBehind && workMode(d, id) === "Studio"
                          ? "Sync delayed"
                          : session) +
                      " · " +
                      workMode(d, id)
                    }
                    title={
                      session === "Missing check-out"
                        ? "Attendance · Checked in at " +
                          time(current(d, id).at) +
                          " on " +
                          dates(day(current(d, id).at)) +
                          ". No check-out after 16 hours."
                        : "Open Attendance"
                    }
                    onClick={() => go("Attendance")}
                  >
                    <i />
                    {offline
                      ? "Offline"
                      : syncBehind && workMode(d, id) === "Studio"
                        ? "Sync delayed"
                        : session}
                    <span
                      className={workMode(d, id) === "WFH" ? "homeMode" : ""}
                    >
                      {" "}
                      · {workMode(d, id)}
                    </span>
                  </button>
                )}
                <Btn
                  className="ghost feedbackBtn"
                  icon={MessageSquarePlus}
                  label="Send feedback"
                  onClick={() => open("Send feedback")}
                />
                <button
                  className="bell"
                  aria-label="Notifications"
                  title={
                    attention
                      ? attention + " unread notifications"
                      : "Notifications"
                  }
                  aria-description={
                    attention ? attention + " unread" : "All read"
                  }
                  onClick={() => open("Notifications")}
                >
                  <Bell size={19} />
                  {attention > 0 && (
                    <b className="unreadCount" aria-hidden="true">
                      {attention > 99 ? "99+" : attention}
                    </b>
                  )}
                </button>
              </header>
              {lookup.results}
              {!process.env.KHP_AUTH && d.temporaryDemo && (
                <div role="alert" className="warning">
                  Browser storage is unavailable. Demo changes last until
                  reload.
                </div>
              )}
              {desk.pending && (
                <span className="qbPending" role="status">
                  Saving workspace…
                </span>
              )}
              {desk.problem && (
                <div role="alert" className="warning">
                  {desk.problem}
                </div>
              )}
              {offline && (
                <div className="warning" role="alert">
                  Reconnecting. Showing the last saved records.{" "}
                  <Btn onClick={() => retry((n) => n + 1)}>Retry now</Btn>
                </div>
              )}
              <main tabIndex={-1} aria-busy={busy || desk.pending}>
                <div className="content">
                  <Screen
                    key={
                      Screen === StudioCollection
                        ? page + pid + (tab === "Overview" ? "/groups" : "/files")
                        : Screen === Personal
                          ? "Personal"
                          : Screen === Messages
                            ? "Messages"
                            : Screen === Notifications
                              ? "Notifications" + inboxVisit
                              : page + pid + tab + sub + anchor
                    }
                  />
                </div>
              </main>
              <nav>
                {["My tasks", "Projects", "Taskboard", "Messages", "More"].map(
                  nav,
                )}
              </nav>
            </div>
          </>
        )}
        {modal?.type === "Picture breakdown" ? (
          <PictureEditor key={modal.file + ":" + modal.v} />
        ) : (
          modal && (
            <Dialog
              key={
                modal.type +
                (modal.key || modal.file || modal.post || modal.task || "")
              }
            />
          )
        )}
        {toast && !modal && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
      </div>
      <React.Fragment key={accessKey(d)}>{process.env.KHP_AUTH ? <remote.Assistant control={assistant} /> : <Assistant control={assistant} />}</React.Fragment>
    </ctx.Provider>
  );
}

function counts(d, p) {
  if (p.summary) {
    const rows = scopeData(d, "p:" + p.id).projects.map(q => q.summary);
    const sum = key => rows.reduce((n, row) => n + row[key], 0);
    return { total: sum("total"), done: sum("completed"), own: sum("mine"),
      unplannedCount: sum("unplanned"), latest: Math.max(0, ...rows.map(row => Date.parse(row.last_activity) || 0)) };
  }
  const ids = scopeData(d, "p:" + p.id).ids;
  const tasks = leafTasks(
    d,
    d.tasks.filter((t) => ids.includes(t.project)),
  );
  const done = tasks.filter(
    (t) => t.phase === pick(d.projects, t.project).done,
  ).length;
  const latest = Math.max(
    0,
    ...d.posts.filter((m) => ids.includes(m.project)).map((m) => m.at),
    ...tasks.flatMap((t) => t.history.map((h) => h.at)),
    ...d.files
      .filter((f) => ids.includes(f.project))
      .map((f) => f.versions.at(-1).at),
  );
  return { total: tasks.length, done, latest, unplannedCount: tasks.filter(t => unplanned(d, t)).length,
    own: tasks.filter(t => assignedTo(t, id) && t.phase !== pick(d.projects, t.project)?.done).length };
}
function StarBtn({ project }) {
  const { d, send } = use(),
    stars = d.prefs.stars || [],
    yes = stars.includes(project);
  return (
    <button
      title={yes ? "Unstar" : "Star project"}
      className={"star " + (yes ? "gold" : "")}
      onClick={(e) => {
        e.stopPropagation();
        send({
          op: "prefs",
          value: {
            stars: yes
              ? stars.filter((z) => z !== project)
              : [...stars, project],
          },
        });
      }}
    >
      <Star size={16} fill={yes ? "currentColor" : "none"} />
    </button>
  );
}
function folderColor(k) {
  return process.env.KHP_AUTH ? ["#8d839e", "#b09773", "#77859f", "#928eac", "#8198a8", "#b68b82", "#a18ba1", "#af8e99", "#77969e"][(parseInt(k, 16) || 0) % 9] : (
    {
      alif: "#8d839e",
      prop: "#b09773",
      may: "#77859f",
      stage: "#928eac",
      web: "#8198a8",
      audio: "#b68b82",
      head: "#a18ba1",
      paint: "#af8e99",
      eye: "#77969e",
    }[k] || "#ae9772"
  );
}
function FolderIcon({ k, expanded = false }) {
  const { d } = use(),
    tone = d.spaces["p:" + k]?.settings.color || folderColor(k);
  const Icon = expanded ? FolderOpen : Folder;
  return <Icon size={21} fill={tone} color={tone} strokeWidth={1.5} />;
}
function Directory() {
  const { d, go, open, feed } = use(),
    [collapsed, set] = useViewSetting("foldedProjects", []),
    [filter, choose] = useViewSetting("directory", "All projects"),
    [grid, mode] = useViewSetting("grid", false),
    [sort, order] = useViewSetting("sort", false),
    [query, search] = useViewSetting("projectName", "");
  const list = d.projects.filter(
      (p) => archived(d, p) === (filter === "Archived"),
    ),
    roots = list.filter((p) => !pick(list, p.parent));
  const recent = suggestions(d, feed).filter((p) => !archived(d, p));
  const tree = filter === "All projects" && !query.trim();
  const attention = new Set(feed.map((r) => r.project));
  const branches = list
    .filter((p) => list.some((x) => x.parent === p.id))
    .map((p) => p.id);
  const folded = branches.some((k) => collapsed.includes(k));
  const visit = (p) => go("Projects", p.id);
  function render(p, depth = 0) {
    const { total, done, latest, unplannedCount } = counts(d, p),
      children = list.filter((x) => x.parent === p.id),
      on = tree && !!children.length && !collapsed.includes(p.id);
    const toggle = () =>
      set(on ? [...collapsed, p.id] : collapsed.filter((x) => x !== p.id));
    return (
      <React.Fragment key={p.id}>
        <div className="dirrow">
          <div className="row namecell" style={{ "--level": depth }}>
            {!!depth && <span className="branchGuide" aria-hidden="true" />}
            <button
              className="expander"
              disabled={!children.length || !tree}
              aria-expanded={children.length && tree ? on : undefined}
              aria-label={(on ? "Collapse " : "Expand ") + p.name}
              onClick={toggle}
            >
              {tree &&
                !!children.length &&
                (on ? <ChevronDown size={15} /> : <ChevronRight size={15} />)}
            </button>
            <div className="row dirname locationRow">
              {d.spaces["p:" + p.id].settings.symbol || (
                <FolderIcon k={p.id} expanded={on} />
              )}
              <span>
                <button
                  className="recordLink"
                  title={p.path}
                  onClick={() => visit(p)}
                >
                  {p.name}
                </button>
                {p.parent && (!tree || !pick(list, p.parent)) && (
                  <small>
                    <ProjectLocation project={p.id} />
                  </small>
                )}
              </span>
            </div>
          </div>
          <button
            className={filter === "To plan" ? "green spPlanCount" : "progress"}
            title={
              unplannedCount +
              " to plan · " +
              done +
              " of " +
              total +
              " complete"
            }
            onClick={() =>
              go(
                "Projects",
                p.id,
                "Tasks",
                filter === "To plan" ? "To plan" : "All tasks",
              )
            }
          >
            {filter !== "To plan" && (
              <div>
                <i
                  style={{ width: (done / (total || 1)) * 100 + "%" }}
                />
              </div>
            )}
            <span>
              {filter === "To plan"
                ? (p.summary?.unplanned ?? d.tasks.filter(t => t.project === p.id && unplanned(d, t)).length) + " to plan"
                : done + "/" + total}
            </span>
          </button>
          <ProjectPages project={p} />
          <Notices project={p} direct={!tree || on} />
          <Faces links ids={users(p)} />
          <span className="muted updated">{latest ? since(latest) : "—"}</span>
          <span className="row end">
            <StarBtn project={p.id} />
            <Btn
              className="ghost"
              label={"Actions for " + p.name}
              icon={MoreHorizontal}
              onClick={() => open("Project options", { project: p.id })}
            />
          </span>
        </div>
        {on && tree && children.map((c) => render(c, depth + 1))}
      </React.Fragment>
    );
  }
  const filtered = (tree && !grid ? roots : list)
    .filter((p) => matches(p.path, query))
    .filter(
      (p) =>
        filter === "All projects" ||
        filter === "Archived" ||
        (filter === "To plan" &&
          (p.summary ? p.summary.unplanned > 0 : d.tasks.some((t) => t.project === p.id && unplanned(d, t)))) ||
        (filter === "Starred"
          ? (d.prefs.stars || []).includes(p.id)
          : filter === "Needs attention" && attention.has(p.id)),
    );
  if (sort) filtered.sort((a, b) => a.name.localeCompare(b.name));
  function card(p) {
    const { total, done, own } = counts(d, p);
    const parent = pick(d.projects, p.parent);
    return (
      <article className="projectCard" key={p.id}>
        <div className="projectLink locationRow">
          <FolderIcon k={p.id} />
          <span>
            <strong>
              <button
                className="recordLink"
                title={p.path}
                onClick={() => visit(p)}
              >
                {p.name}
              </button>
            </strong>
            <small>
              {parent ? (
                <ProjectLocation project={parent.id} />
              ) : own ? (
                plural(own, "task") + " for you"
              ) : total ? (
                done + " of " + plural(total, "task") + " complete"
              ) : (
                "No tasks yet"
              )}
            </small>
          </span>
        </div>
        <Notices project={p} direct />
        {grid && <ProjectPages project={p} />}
        {grid && <StarBtn project={p.id} />}
      </article>
    );
  }
  return (
    <>
      <Heading
        actions={
          d.admin ? (
            <Btn
              className="primary"
              icon={Plus}
              onClick={() => open("New project")}
            >
              New project
            </Btn>
          ) : (
            !!list.length && (
              <Btn
                className="primary"
                icon={Plus}
                onClick={() => open("New task")}
              >
                New task
              </Btn>
            )
          )
        }
      >
        Projects
      </Heading>
      {tree && !grid && recent.length > 0 && (
        <section className="recent">
          <h2>Suggested projects</h2>
          <div className="cards">{recent.map(card)}</div>
        </section>
      )}
      <div className="dirbar directoryTools">
        <Tabs
          values={[
            "All projects",
            "Starred",
            "Needs attention",
            "To plan",
            "Archived",
            ...(d.recycle?.length || filter === "Trash" ? ["Trash"] : []),
          ]}
          active={filter}
          set={choose}
        />
        <div className="row">
          {filter !== "Trash" && (
            <Find label="Filter projects" value={query} set={search} />
          )}
          <div className="switch">
            <Btn
              icon={List}
              label="List view"
              className={!grid ? "active" : ""}
              onClick={() => mode(false)}
            />
            <Btn
              icon={LayoutGrid}
              label="Grid view"
              className={grid ? "active" : ""}
              onClick={() => mode(true)}
            />
          </div>
        </div>
      </div>
      {filter === "Trash" ? (
        <div className="panel box">
          {d.recycle?.length ? (
            d.recycle.map((x) => (
              <div className="spLine" key={x.id}>
                <span className="spFill">
                  {x.name}
                  {x.at && <small>{since(x.at)}</small>}
                </span>
                <Btn onClick={() => open("Restore project", { restore: x.id })}>
                  Restore
                </Btn>
              </div>
            ))
          ) : (
            <Empty>No deleted projects.</Empty>
          )}
        </div>
      ) : !filtered.length ? (
        <Empty>
          {query.trim() ? (
            <>
              <span>No projects match this search</span>{" "}
              <Btn onClick={() => search("")}>Clear search</Btn>
            </>
          ) : filter === "Archived" ? (
            "No archived projects."
          ) : filter === "To plan" ? (
            "All tasks have dates and assignees."
          ) : !list.length ? (
            d.admin ? (
              <div className="firstProject">
                <h2>Create your first project</h2>
                <p>
                  Start with a name and a workflow. You can add your team, files
                  and tasks inside the project.
                </p>
                <div className="row wrap">
                  <Btn
                    className="primary"
                    icon={Plus}
                    onClick={() => open("New project")}
                  >
                    Create project
                  </Btn>
                  <Btn onClick={() => go("Admin", "Users")}>Manage people</Btn>
                </div>
              </div>
            ) : d.supervisor ? (
              <>No projects assigned yet. Contact <MemberLink u={d.supervisor} /> for access.</>
            ) : (
              "No projects assigned yet. Ask a portal admin for access."
            )
          ) : filter === "Needs attention" ? (
            "You're caught up."
          ) : (
            "Star a project to keep it here."
          )}
        </Empty>
      ) : grid ? (
        <div className="cards">{filtered.map(card)}</div>
      ) : (
        <section className="directory panel">
          <div className="dirrow dirhead">
            <div className="row nameHeading">
              {tree && !!branches.length && (
                <button
                  className="foldAll"
                  title={
                    folded
                      ? "Expand all subprojects"
                      : "Collapse all subprojects"
                  }
                  aria-label={
                    folded
                      ? "Expand all subprojects"
                      : "Collapse all subprojects"
                  }
                  onClick={() => set(folded ? [] : branches)}
                >
                  {folded ? (
                    <ChevronRight size={15} />
                  ) : (
                    <ChevronDown size={15} />
                  )}
                </button>
              )}
              <button onClick={() => order(!sort)}>
                Project name{" "}
                {sort ? <ArrowUp size={13} /> : <ChevronsUpDown size={13} />}
              </button>
            </div>
            <span title="Includes accessible subprojects">
              {filter === "To plan" ? "Planning" : "Task progress"}
            </span>
            <span className="pagesHeading">Pages</span>
            <span>Updates</span>
            <span className="memberhead">Members</span>
            <span className="updated">Last activity</span>
            <span />
          </div>
          {filtered.map((p) => render(p))}
        </section>
      )}
    </>
  );
}
function Project() {
  const { d, p, tab, sub, open, go, refresh, remote } = use(),
    [scope, set] = useViewSetting("subprojects", !!d.prefs.scope);
  const [arranging, customize] = useState(false);
  useEffect(() => customize(false), [p?.id, tab]);
  if (!p) return <Missing />;
  const ctx = scopeData(d, "p:" + p.id, scope),
    { ids, tasks } = ctx,
    settings = ctx.space.settings;
  const children = d.projects.filter(
    (x) => x.parent === p.id && (archived(d, p) || !archived(d, x)),
  );
  const overview = tab === "Overview",
    boards = d.boards.filter((b) => ids.includes(b.project));
  const taskPanel = <TaskPane ctx={ctx} TaskList={TaskList} compact />;
  const thread = <Thread ids={ids} target={p.id} />;
  return (
    <>
      {overview && <SpaceIdentity ctx={ctx} />}
      <Heading
        sub={[
          archived(d, p) ? "Archived" : "",
          settings.structure !== "Project" ? settings.structure : "",
          settings.type !== "Custom" ? settings.type : "",
          settings.description,
          settings.stage,
          settings.runtime ? settings.runtime + " min" : "",
          settings.due ? "Due " + dates(settings.due) : "",
          settings.supervisor
            ? <>Supervisor · <MemberLink u={settings.supervisor} /></>
            : "",
        ]
          .filter(Boolean)
          .map((item,i) => <React.Fragment key={i}>{i > 0 && " · "}{item}</React.Fragment>)}
        actions={
          <>
            <Faces links ids={users(p)} />
            <Btn
              icon={Upload}
              disabled={process.env.KHP_AUTH && p.record?.can_upload === false}
              title={process.env.KHP_AUTH && p.record?.can_upload === false ? "Upload permission required" : undefined}
              onClick={() => open("Upload", { project: p.id })}
            >
              Upload
            </Btn>
            <Btn
              icon={Plus}
              onClick={() => open("New task", { project: p.id })}
            >
              New task
            </Btn>
            <OpenBoard project={p.id} />
            <Btn
              icon={MoreHorizontal}
              label="Project options"
              onClick={() => open("Project options", { project: p.id })}
            />
          </>
        }
      >
        {settings.symbol}{" "}
        {overview ? p.name : <ProjectLocation project={p.id} short />}
        <StarBtn project={p.id} />
      </Heading>
      <div className="dirbar spNav">
        <ProjectPages project={p} tabs />

        <div className="row projectControls">
          {overview && (
            <Btn
              icon={SlidersHorizontal}
              className="ghost green"
              aria-pressed={arranging}
              disabled={arranging}
              label="Customize overview"
              onClick={() => customize(true)}
            >
              Customize
            </Btn>
          )}
          {!!children.length &&
            !["Files", "People"].includes(tab) &&
            !(
              tab === "Production" && ["Org chart", "Episodes"].includes(sub)
            ) && (
              <Toggle
                label="Include subprojects"
                on={scope}
                toggle={() => {
                  set(!scope);
                  if (process.env.KHP_AUTH) refresh();
                }}
              />
            )}
        </div>
      </div>
      {overview && (
        <ProjectPanels
          key={p.id}
          scope={ctx}
          canConnect={linkedPanels}
          connect={(kind, source) => (
            <Slot
              kind={kind}
              ctx={source ? scopeData(d, source) : ctx}
              TaskList={TaskList}
              Thread={Thread}
              Calendar={Calendar}
            />
          )}
          editing={arranging}
          onExit={() => customize(false)}
          boards={boards}
          tasks={tasks}
          ids={ids}
          slots={{
            tasks: taskPanel,
            thread,
            files: <Files project={p.id} mini />,
            creative: (
              <>
                <div className="between">
                  <h2>
                    {children.length ? "Subprojects & creative files" : "Creative files"}
                  </h2>
                  {manager && (
                    <Btn
                      className="ghost green"
                      icon={FolderPlus}
                      onClick={() => open("New subproject", { project: p.id })}
                    >
                      New subproject
                    </Btn>
                  )}
                </div>
                <div className="tiles">
                  {children.map((x) => (
                    <article key={x.id} className="tile panel childProject">
                      <div className="between">
                        <button
                          className="row dirname"
                          onClick={() => go("Projects", x.id)}
                        >
                          <FolderIcon k={x.id} />
                          <span>
                            {x.name}
                            <small>
                              {plural(counts(d, x).total, "task")}
                            </small>
                          </span>
                        </button>
                        <Notices project={x} />
                      </div>
                      <ProjectPages project={x} />
                    </article>
                  ))}
                  {boards.map((x) => (
                    <button
                      className="tile panel"
                      key={x.id}
                      onClick={() => go(...boardRoute(x, savedTool(d, x)))}
                    >
                      <CreativeIcon kind={x.type} size={22} />
                      <span>
                        {x.name}
                        <small>
                          {x.canvas ? "Canvas" : moduleLabel(savedTool(d, x))}
                          {x.project !== p.id &&
                            " · " + pick(d.projects, x.project)?.name}
                        </small>
                      </span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                  {!boards.length && !children.length && (
                    ["Cutroom", "SceneFlow", "Canvas"].map((family) => (
                  <Btn key={family} icon={Link2} onClick={() => go(family, "p:" + p.id)}>
                    Open {family}
                  </Btn>
                ))
                  )}
                </div>
              </>
            ),
          }}
        />
      )}
      {tab === "Files" && <Files project={p.id} />}
      <SpacePage
        ctx={ctx}
        TaskList={TaskList}
        Thread={Thread}
        Calendar={Calendar}
      />
      {tab === "Thread" && thread}
      {process.env.KHP_AUTH && (overview || tab==="Production") && <remote.ProjectRecords key={p.id+tab+sub} project={p}
        section={overview ? "Overview" : sub || "Progress"}/>}
    </>
  );
}
function Missing() {
  const { go, page, p } = use();
  const kind={Cutroom:"writer",Moodboard:"writer",SceneFlow:"flow",Storyboard:"story"}[page];
  const disabled=kind&&p?.moduleRights?.[kind]==="Off";
  return (
    <Empty>
      {disabled?"Module inactive. Your saved documents and tasks are preserved.":"This record is unavailable."}{" "}
      {disabled && p?.managers.includes(id) && <Btn onClick={()=>go("Projects",p.id,"People")}>Project tools</Btn>}
      <Btn onClick={() => go("Projects")}>Back to projects</Btn>
    </Empty>
  );
}
function Thumb({ f, v = f.versions?.length || 1 }) {
  const source = f.versions?.[v - 1]?.src || f.src;
  return (
    <div className="thumb">
      {imgFile(f) ? (
        <img src={fileUrl(f, v)} alt="" />
      ) : !process.env.KHP_AUTH && source === "spin.mp4" ? (
        <>
          <img src="/cover.jpg" alt="" />
          <Play className="play" fill="white" />
        </>
      ) : !process.env.KHP_AUTH && source === "alif.blend" ? (
        <img src="/study.jpg" alt="" />
      ) : (
        <File size={32} />
      )}
    </div>
  );
}
function Files({ project, mini = false }) {
  const { d, open, go, feed, send } = use(),
    files = d.files
      .filter((f) => f.project === project)
      .sort((a, b) => b.versions.at(-1).at - a.versions.at(-1).at),
    [list, set] = useState(!mini);
  return (
    <section className="files">
      <div className="between">
        <h2>
          Files <em>{files.length}</em>
        </h2>
        {mini ? (
          <Btn
            className="ghost green"
            onClick={() => go("Projects", project, "Files")}
          >
            View all <ArrowRight size={15} />
          </Btn>
        ) : (
          <div className="row">
            <Btn
              icon={Images}
              onClick={() => open("Link from Library", { project })}
            >
              Library
            </Btn>
            <Btn icon={list ? LayoutGrid : List} onClick={() => set(!list)}>
              {list ? "Grid" : "List"}
            </Btn>
          </div>
        )}
      </div>
      <div className={"projectFiles " + (list ? "fileRows" : "fileTiles")}>
        {files.slice(0, mini ? 4 : undefined).map((f) => (
          <div key={f.id} className="fileActionWrap">
            <button
              className="projectFile"
              title={f.name}
              onClick={() => {
                const event = feed.find((r) => r.file === f.id);
                if (event) send({ op: "read", ids: [event.id] });
                open("File details", { file: f.id });
              }}
            >
              <FileSymbol file={f} />
              {feed.some((r) => r.file === f.id) && (
                <i className="dot" title="New file activity" />
              )}
              <div>
                <strong>{f.name}</strong>
                <small>
                  v{f.versions.length} · {size(f.versions.at(-1).size)} ·{" "}
                  {since(f.versions.at(-1).at)}
                </small>
              </div>
            </button>
            <PictureButton file={f} compact />
          </div>
        ))}
      </div>
      {!files.length && <Empty>Upload a file to this project.</Empty>}
    </section>
  );
}
function TaskList({ items, showPath = true }) {
  const { d, open, send, feed, now } = use();
  return items.length ? (
    items.map((t) => {
      const project = pick(d.projects, t.project),
        done = t.phase === project.done,
        status = taskStatus(t, project.done, day(now)),
        action = done ? "Reopen" : "Move to " + project.done;
      return (
        <div className="taskrow" key={t.id}>
          <button
            className="taskStatusAction"
            aria-label={action + " · " + t.title}
            aria-description={status}
            disabled={
              (!manager && t.owner !== id) ||
              (done && project.phases.length === 1)
            }
            title={status + " · " + action}
            onClick={() =>
              send(
                {
                  op: "move",
                  task: t.id,
                  project: t.project,
                  phase: done
                    ? project.phases.find((x) => x !== project.done)
                    : project.done,
                },
                "Task updated",
              )
            }
          >
            <TaskSymbol task={t} />
          </button>
          <div className="tasktitle locationRow">
            <button
              className="recordLink"
              onClick={() => open("Task details", { task: t.id })}
            >
              {feed.some(
                (x) => x.task === t.id && !x.comment && !d.read.includes(x.id),
              ) && <i className="freshTask" title="Unread task update" />}
              {t.title}
            </button>
            {showPath && (
              <small>
                <ProjectLocation project={t.project} />
              </small>
            )}
            {t.blocked && <small className="red">Blocked · {t.blocked}</small>}
          </div>
          <TaskSignals t={t} />
          <Badge value={t.phase} />
          <span className="date">
            {t.due === day() ? "Today" : dates(t.due)}
          </span>
          <Avatar link u={t.owner} s={20} />
        </div>
      );
    })
  ) : (
    <Empty>No tasks here yet.</Empty>
  );
}

function Boards() {
  const boardContext = use();
  const { d, p, pid, go, open } = boardContext,
    [mine, set] = useViewSetting("mine", false),
    [q, find] = useViewSetting("taskSearch", "");
  if (pid && !p) return <Missing />;
  const projects = p ? [p] : d.projects;
  if (!projects.length)
    return (
      <>
        <Heading>Taskboard</Heading>
        <Empty>Taskboards appear here when you join a project.</Empty>
      </>
    );
  const move = (t, phase) => {
    if (t && phase !== t.phase) phaseChange(boardContext, t, phase);
  };
  return (
    <>
      <Heading
        actions={
          <Btn
            icon={Plus}
            className="primary"
            onClick={() => open("New task", { project: pid })}
          >
            New task
          </Btn>
        }
      >
        {p ? <ProjectLocation project={p.id} short /> : "Taskboard"}
      </Heading>
      <div className="toolbar">
        <Select
          first="All projects"
          label="Select a project"
          options={d.projects.map((p) => [p.id, p.path])}
          value={pid}
          onChange={(k) => go("Taskboard", k)}
        />
        <input
          placeholder="Search tasks"
          value={q}
          onChange={(e) => find(e.target.value)}
        />
        <Toggle label="My tasks" on={mine} toggle={() => set(!mine)} />
        <DeskUndo />
      </div>
      {projects.map((pr) => {
        const items = d.tasks.filter(
          (t) =>
            t.project === pr.id &&
            (!mine ||
              responsible(t, boardContext.desk.local.plans?.[t.id], id)) &&
            matches(t.title, q),
        );
        if (!p && !items.length && (q || mine)) return null;
        return (
          <section key={pr.id} className="board">
            <div className="between wrap">
              <div className="row boardLocation">
                <FolderIcon k={pr.id} />
                <h3>
                  <ProjectLocation project={pr.id} />
                </h3>
                <em>
                  {items.filter((x) => x.phase === pr.done).length}/
                  {items.length}
                </em>
              </div>
              <div className="row">
                {manager && (
                  <Btn
                    className="ghost"
                    icon={SlidersHorizontal}
                    onClick={() => open("Manage phases", { project: pr.id })}
                  >
                    Manage phases
                  </Btn>
                )}
                {p ? (
                  <Btn icon={X} onClick={() => closeBoard("Taskboard")}>
                    Close board
                  </Btn>
                ) : (
                  <OpenBoard project={pr.id} />
                )}
              </div>
            </div>
            {!pr.phases.length ? (
              <Empty>Workflow not configured yet.</Empty>
            ) : (
              <div className={"lanes " + (p ? "focus" : "")}>
                {pr.phases.map((phase, i) => {
                  const cards = items.filter((t) => t.phase === phase);
                  return (
                    <div
                      className="lane"
                      key={phase}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) =>
                        move(
                          pick(items, e.dataTransfer.getData("text/plain")),
                          phase,
                        )
                      }
                    >
                      <h4>
                        <i
                          style={{
                            background: process.env.KHP_AUTH ? ["#8198a8", "#8d839e", "#77859f", "#928eac", "#b68b82", "#77859f"][i % 6] : folderColor(
                              ["web", "alif", "may", "stage", "audio", "may"][
                                i
                              ],
                            ),
                          }}
                        />
                        {phase} <em>{cards.length}</em>
                      </h4>
                      {cards.map((t) => (
                        <article
                          className="kanban panel"
                          key={t.id}
                          draggable={manager || t.owner === id}
                          onDragStart={(e) =>
                            e.dataTransfer.setData("text/plain", t.id)
                          }
                        >
                          <button
                            className="tasktitle"
                            onClick={() => open("Task details", { task: t.id })}
                          >
                            <TaskSymbol task={t} />
                            <span>{t.title}</span>
                          </button>
                          {t.blocked && <small className="red">Blocked</small>}
                          <TaskSignals t={t} compact />
                          <div className="between">
                            <small>{dates(t.due)}</small>
                            <Avatar link u={t.owner} s={19} />
                          </div>
                          {(manager || t.owner === id) && (
                            <Select
                              label={"Move " + t.title}
                              value={phase}
                              options={pr.phases}
                              onChange={(v) => move(t, v)}
                            />
                          )}
                        </article>
                      ))}
                      <Btn
                        className="ghost"
                        icon={Plus}
                        onClick={() =>
                          open("New task", { project: pr.id, phase })
                        }
                      >
                        Add task
                      </Btn>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
function MoreTaskActions() {
  const { d, open } = use();
  const [expanded, toggle] = useState(false);
  const menu = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!expanded) return;
    const close = (e) => {
      if (!menu.current?.contains(e.target)) toggle(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [expanded]);
  function dismiss() {
    trigger.current?.focus();
    toggle(false);
  }
  return (
    <div
      className="personalMenu"
      ref={menu}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
      onKeyDown={(e) => {
        if (expanded && e.key === "Escape") {
          e.preventDefault();
          dismiss();
        }
      }}
    >
      <Btn
        ref={trigger}
        icon={MoreHorizontal}
        label="More task actions"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      />
      {expanded && (
        <div className="personalOptions" role="group" aria-label="Task actions">
          {[
            ...(d.projects.length
              ? [["Import or export", FileInput, "Cutroom task file"]]
              : []),
            ["Quick capture", ListPlus],
            ["Workspace data", Database],
          ].map(([label, icon, modal]) => (
            <Btn
              key={label}
              icon={icon}
              className="ghost"
              onClick={() => {
                dismiss();
                open(modal || label);
              }}
            >
              {label}
            </Btn>
          ))}
        </div>
      )}
    </div>
  );
}

function Personal() {
  const {
    d,
    pid,
    tab: person,
    sub,
    go,
    open,
    desk: { local },
  } = use();
  const views = ["Active", "Review", "Complete", "Sheet"];
  const tab =
    pid === "Completed" ? "Complete" : views.includes(pid) ? pid : "Active";
  const panel = pid === "Week" || sub === "Week" ? "My week" : "My performance";
  const selectPanel = (value) => {
    const section = value === "My week" ? "Week" : "Performance";
    if (tab === "Active") go("My tasks", section);
    else go("My tasks", tab, person, section);
  };
  const tasks = d.tasks.filter(
    (t) =>
      responsible(t, local.plans?.[t.id], id) &&
      taskView(t, pick(d.projects, t.project)) === tab,
  );
  const groups =
    tab === "Review"
      ? {
          "Awaiting review": (t) =>
            (t.review || t.phase).toLowerCase() !== "approved",
          Approved: (t) => (t.review || t.phase).toLowerCase() === "approved",
        }
      : tab === "Complete"
        ? { Completed: () => true }
        : {
            "Changes requested": (t) => t.review === "Changes requested",
            Overdue: (t) => !t.review && t.due && t.due < day(),
            Today: (t) => !t.review && t.due === day(),
            Upcoming: (t) => !t.review && t.due > day(),
            "To plan": (t) => !t.review && !t.due,
          };
  return (
    <>
      <Heading
        actions={
          <>
            <MoreTaskActions />
            {!!d.projects.length && (
              <Btn
                className="primary"
                icon={Plus}
                onClick={() => open("New task")}
              >
                New task
              </Btn>
            )}
          </>
        }
      >
        My tasks
      </Heading>
      <div className="deskBar workspaceTabs personalTabs">
        <Tabs
          active={tab}
          set={(v) => {
            if (panel === "My week")
              go(
                "My tasks",
                ...(v === "Active" ? ["Week"] : [v, "Overview", "Week"]),
              );
            else go("My tasks", ...(v === "Active" ? [] : [v]));
          }}
          values={views}
        />
        <WorkspaceActions undo={tab !== "Sheet"} data={false} />
      </div>
      {(tab === "Active" || tab === "Sheet") && <UnassignedDrafts />}
      {tab === "Sheet" ? (
        <TaskSheet key={person} />
      ) : (
        <div className="personalRows">
          {Object.entries(groups).map(([k, fn]) => {
            const items = tasks
              .filter(fn)
              .sort((a, b) => (a.due || "").localeCompare(b.due || ""));
            return (
              !!items.length && (
                <div key={k} className="panel box section">
                  <h2>
                    {k} <em>{items.length}</em>
                  </h2>
                  <TaskList items={items} />
                </div>
              )
            );
          })}
          {!tasks.length && (
            <Empty>
              {tab === "Review"
                ? "No tasks awaiting review."
                : "No tasks in this view."}
            </Empty>
          )}
        </div>
      )}
      <section className="personalInsights" aria-label="Personal summary">
        <Tabs
          values={["My performance", "My week"]}
          active={panel}
          set={selectPanel}
        />
        {panel === "My week" ? <MyWeek /> : <MyPerformance />}
      </section>
    </>
  );
}
function Thread({ ids, target, parent = undefined, full = false, inbox = undefined, focusPost = undefined }) {
  const {
    d,
    open,
    send,
    unread,
    go,
    desk: { local },
  } = use();
  const [toolsVisible, showTools] = useState(false),
    [query, find] = useState(""),
    [mode, filter] = useState("All");
  const modules = useModuleThreads(target, toolsVisible);
  const filtering = toolsVisible && (!!query || mode !== "All" || modules.active);
  const project = pick(d.projects, target),
    room =
      project?.name ||
      (target.startsWith("dm:")
        ? <MemberLink u={target.split(":").slice(1).find((x) => x !== id)} />
        : "#" + (pick(d.teams, target.slice(5))?.name || target.slice(5)));
  const [respond, setReply] = useState(null),
    [expanded, expand] = useState([]);
  const reply = pick(d.posts, respond);
  const inConversation = (m) =>
    ids.includes(m.project) &&
    (!parent || m.id === parent || m.parent === parent);
  const selected = filtering
    ? new Set(
        d.posts
          .filter(
            (m) =>
              inConversation(m) &&
              (!modules.active || modules.includes(m) ||
                (m.parent && modules.includes(pick(d.posts, m.parent) || m))) &&
              messageMatches(d, m, mode, query, local),
          )
          .map((m) => m.parent || m.id),
      )
    : null;
  const posts = d.posts.filter(
    (m) =>
      inConversation(m) &&
      (parent ? m.id === parent : !m.parent) &&
      (!selected || selected.has(m.id)),
  );
  const timeline = useRef(null);
  useEffect(() => {
    if (focusPost)
      timeline.current?.querySelector('[aria-current="true"][data-message]')
        ?.scrollIntoView({ block: "nearest" });
    if (full && !focusPost && timeline.current)
      timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [target, full, focusPost]);
  function reveal(messageId) {
    requestAnimationFrame(() => {
      const el = timeline.current?.querySelector(
        '[data-message="' + messageId + '"]',
      );
      el?.querySelector(".nested:last-child")?.scrollIntoView({
        block: "nearest",
      });
    });
  }
  function respondTo(m) {
    setReply(m.id);
    expand([...new Set([...expanded, m.id])]);
    reveal(m.id);
  }
  const render = (m, nested = false) => {
    const replies = d.posts.filter((r) => r.parent === m.id && r.project === m.project);
    const showing = parent || filtering || expanded.includes(m.id) || (!!focusPost && replies.some(p=>p.id===focusPost));
    return (
      <article
        data-message={m.id}
        aria-current={focusPost === m.id || undefined}
        key={m.id}
        className={"post" + (nested ? " nested" : "")}
      >
        <Avatar link u={m.author} />
        <div>
          <div className="row">
            <strong><MemberLink u={m.author} /></strong>
            <small title={dates(m.at) + " " + time(m.at)}>{since(m.at)}</small>
            {unread.includes(m) && <i className="dot" title="Unread" />}
            {process.env.KHP_AUTH && m.record?.edited_at && !m.record.retracted && <small>Edited</small>}
            {(!process.env.KHP_AUTH || !m.record?.retracted) && <MessageTools message={m} />}
          </div>
          {ids.length > 1 && !nested && (
            <small>
              <ProjectLocation project={m.project} />
            </small>
          )}
          <MessageBody message={m} />
          {!nested && !parent && (
            <div className="replyActions">
              {!!replies.length && !filtering && (
                <button
                  onClick={() => {
                    expand(
                      showing
                        ? expanded.filter((x) => x !== m.id)
                        : [...expanded, m.id],
                    );
                    if (!showing) reveal(m.id);
                  }}
                >
                  <MessageCircle size={13} />
                  {showing
                    ? "Hide replies"
                    : replies.length === 1
                      ? "1 reply"
                      : replies.length + " replies"}
                  {!showing && replies.some((r) => unread.includes(r)) && (
                    <i className="dot" />
                  )}
                </button>
              )}
              <button onClick={() => respondTo(m)}>
                <Reply size={13} />
                Reply
              </button>
            </div>
          )}
          {showing && replies.map((r) => render(r, true))}
        </div>
      </article>
    );
  };
  return (
    <div className="panel box discussion">
      <div className="between threadHeading">
        <div>
          {full && (
            <button
              className="chatBack"
              aria-label="All conversations"
              onClick={() => inbox ? inbox.select("") : go("Messages")}
            >
              <ChevronLeft size={18} />
            </button>
          )}
          <h2>{parent ? "Discussion" : full ? room : "Main thread"}</h2>
          <small>
            {project ? (
              <ProjectLocation project={project.id} />
            ) : target.startsWith("dm:") ? (
              "Direct message"
            ) : (
              "Team channel"
            )}
          </small>
        </div>
        <div className="row">
          {!parent && (
            <Btn
              icon={SlidersHorizontal}
              className="ghost"
              label="Conversation tools"
              aria-expanded={toolsVisible}
              onClick={() => showTools(!toolsVisible)}
            />
          )}
          {full && project && (
            <>
              <OpenBoard project={target} iconOnly />
              <Btn
                icon={FolderOpen}
                className="ghost"
                label="Open project"
                onClick={() => go("Projects", target)}
              />
              <Btn
                icon={File}
                className="ghost"
                label="Project files"
                onClick={() => go("Projects", target, "Files")}
              />
            </>
          )}
          {unread.some(inConversation) && (
            <Btn
              className="ghost"
              label="Mark conversation as read"
              icon={CheckCheck}
              onClick={() =>
                send(
                  {
                    op: "read",
                    ids: d.posts.filter(inConversation).map((m) => m.id),
                  },
                  "Marked as read",
                )
              }
            />
          )}
        </div>
      </div>
      {toolsVisible && (
        <ThreadOptions
          target={target}
          modules={modules}
          mode={mode}
          setMode={filter}
          query={query}
          find={find}
        />
      )}
      <div ref={timeline} className="timeline">
        {posts.map((m) => render(m))}
        {!posts.length && (
          <Empty>
            {filtering ? "No matching messages" : "Start the conversation"}
          </Empty>
        )}
      </div>
      <Composer
        key={respond || parent || target}
        target={reply?.project || target}
        parent={parent || respond}
        reply={reply}
        stop={() => setReply(null)}
        submitted={() => {
          setReply(null);
          if (respond) reveal(respond);
          else
            requestAnimationFrame(() => {
              if (timeline.current)
                timeline.current.scrollTop = timeline.current.scrollHeight;
            });
        }}
      />
    </div>
  );
}
function EditorMessages() {
  const { modal } = use();
  const [selected, select] = useState(modal.conversation);
  return <Messages inbox={{ selected, select }} />;
}
function Messages({ inbox = undefined }) {
  const {
    d,
    pid: routeId,
    go,
    unread,
    chatList: mainList,
    desk: { local },
  } = use();
  const editorList = useRef({ top: 0, query: "", selected: "" });
  const chatList = inbox ? editorList : mainList;
  const pid = inbox ? inbox.selected : routeId;
  const list = useRef(null);
  const [q, find] = useState(() =>
    pid && pid !== chatList.current.selected ? "" : chatList.current.query,
  );
  useLayoutEffect(() => {
    const el = list.current;
    chatList.current.query = q;
    if (!el?.clientHeight) return;
    el.scrollTop = chatList.current.top;
    // Reveal an externally opened conversation without moving a row clicked in the list.
    const selected = el.querySelector('[aria-current="page"]');
    if (pid && selected && chatList.current.selected !== pid) {
      const row = selected.getBoundingClientRect();
      const viewport = el.getBoundingClientRect();
      const top = el
        .querySelector(".channelTitle")
        .getBoundingClientRect().bottom;
      if (row.top < top) el.scrollTop += row.top - top;
      else if (row.bottom > viewport.bottom)
        el.scrollTop += row.bottom - viewport.bottom;
    }
    chatList.current.top = el.scrollTop;
    if (pid) chatList.current.selected = pid;
  }, [pid, chatList]);
  const sortKey = "khp/messages/sort/v1/" + id;
  const [sort, setSort] = useState(() => savedMessageSort(id));
  const { entries, groups } = conversationList(
    d,
    id,
    name,
    sort,
    local.favorites,
  );
  const [first] = useState(() => entries[0]?.[0]);
  const last = chatList.current.selected;
  const target =
    pid ||
    (process.env.KHP_AUTH && !inbox && d.defaultChannel) ||
    (entries.some(([v]) => v === last)
      ? last
      : entries.some(([v]) => v === first)
        ? first
        : entries[0]?.[0]);
  const visible = groups
    .map(([k, links]) => [
      k,
      links.filter(([, n, path]) => matches(n + " " + (path || ""), q)),
    ])
    .filter(([, links]) => links.length);
  return (
    <div className={"messagePage " + (pid ? "inChat" : "")}>
      <div className="chat">
        <section
          className="panel channelList"
          ref={list}
          aria-label="Conversations"
          onScroll={(e) => {
            if (e.currentTarget.clientHeight)
              chatList.current.top = e.currentTarget.scrollTop;
          }}
        >
          <div className="channelTitle">
            {!inbox && <h1>Messages</h1>}
            <label>
              <Search size={15} />
              <input
                placeholder="Find a conversation"
                aria-label="Find a conversation"
                value={q}
                onChange={(e) => {
                  chatList.current.query = e.target.value;
                  chatList.current.top = list.current.scrollTop = 0;
                  find(e.target.value);
                }}
              />
            </label>
            <div className="conversationSort">
              <span>Sort by</span>
              <select
                aria-label="Sort by"
                value={sort}
                onChange={(e) => {
                  const value = e.target.value;
                  chatList.current.top = list.current.scrollTop = 0;
                  setSort(value);
                  try {
                    localStorage.setItem(sortKey, value);
                  } catch {
                    // The current selection still works without persistence.
                  }
                }}
              >
                {sortOptions.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </div>
          </div>
          {visible.map(([k, links]) => (
            <div className="group" key={k}>
              {k && <small>{k}</small>}
              {links.map(([v, n, path, u]) => {
                const count = d.conversations?.[v]?.unread ?? unread.filter((x) => x.project === v).length;
                const selectChannel = () => {
                  chatList.current.top = list.current.scrollTop;
                  chatList.current.selected = v;
                  if (inbox) inbox.select(v);
                  else go("Messages", v);
                };
                const label = n + (count ? ", " + count + " unread" : "");
                const selected = target === v;
                const style = "channel " + (selected ? "selected" : "");
                if (u) return (
                  <div key={v} className={style + " directChannel"} aria-current={selected ? "page" : undefined}>
                    <Avatar link u={u} s={20} />
                    <MemberLink u={u}>{n}</MemberLink>
                    <button aria-label={"Message " + label} title={"Message " + n} onClick={selectChannel}>
                      {count > 0 && <b className="unreadCount">{count}</b>}
                      <MessageSquare size={15} />
                    </button>
                  </div>
                );
                return (
                  <button key={v} aria-label={label} title={path || n} className={style}
                    aria-current={selected ? "page" : undefined} onClick={selectChannel}>
                    {path ? (
                      <Folder
                        size={15}
                        fill={folderColor(v)}
                        color={folderColor(v)}
                      />
                    ) : (
                      <Users size={15} />
                    )}
                    <span>
                      {n}
                      {path && path !== n && (
                        <small>
                          {path.split(" / ").slice(0, -1).join(" / ")}
                        </small>
                      )}
                    </span>
                    {count > 0 && <b className="unreadCount">{count}</b>}
                  </button>
                );
              })}
            </div>
          ))}
          {!visible.length && <Empty>No matching conversations.</Empty>}
        </section>
        {entries.some(([v]) => v === target) ? (
          <React.Fragment key={target}>
            <Thread full ids={[target]} target={target} inbox={inbox} focusPost={process.env.KHP_AUTH && !inbox ? d.parts[2] : undefined} />
          </React.Fragment>
        ) : !target ? (
          <Empty>
            Conversations appear here when you join a team or project.
          </Empty>
        ) : (
          <Missing />
        )}
      </div>
    </div>
  );
}
function AttendanceMonth() {
  const { d, open, remote } = use(),
    [sel, set] = useState(day());
  const date = new Date(sel + "T12:00:00Z"),
    year = date.getUTCFullYear(),
    month = date.getUTCMonth();
  const monthDay = (i) =>
    new Date(Date.UTC(year, month, i, 6)).toISOString().slice(0, 10);
  const first = (new Date(monthDay(1)).getUTCDay() + 6) % 7;
  const days = Array.from(
    {
      length:
        Math.ceil(
          (first + new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) / 7,
        ) * 7,
    },
    (_, i) => monthDay(i - first + 1),
  );
  const [monthData,changeMonth] = useState(null), [attempt,retry]=useState(0);
  const start=days[0], end=days.at(-1);
  useEffect(()=>{
    if (!process.env.KHP_AUTH) return;
    const ctl=new AbortController();
    remote.monthAttendance(start,end,ctl.signal).then(events=>{
      if (!ctl.signal.aborted) changeMonth({start,events});
    }).catch(e=>{
      if (!ctl.signal.aborted) changeMonth({start,error:remote.problem(e)});
    });
    return ()=>ctl.abort();
  },[start,end,remote,d.rev,attempt]);
  const visible=process.env.KHP_AUTH && monthData?.start===start ? monthData.events || [] : d.events;
  const events = (v) =>
    visible.filter((e) => e.user === id && (e.workDate || day(e.at)) === v);
  const step = (n) =>
    set(new Date(Date.UTC(year, month + n, 1, 6)).toISOString().slice(0, 10));
  return (
    <div className="panel box section">
      <div className="between">
        <h2>{dates(sel, { month: "long", year: "numeric" })}</h2>
        <div className="row">
          <Btn
            icon={ChevronLeft}
            label="Previous month"
            onClick={() => step(-1)}
          />
          <Btn onClick={() => set(day())}>Today</Btn>
          <Btn icon={ChevronRight} label="Next month" onClick={() => step(1)} />
        </div>
      </div>
      {process.env.KHP_AUTH && (monthData?.start!==start ? <small role="status">Loading attendance…</small> :
        monthData.error && <div role="alert">{monthData.error} <Btn onClick={()=>retry(n=>n+1)}>Retry</Btn></div>)}
      <div className="calendar attcal">
        {"Mon Tue Wed Thu Fri Sat Sun".split(" ").map((n) => (
          <small key={n}>{n}</small>
        ))}
        {days.map((v) => {
          const info = events(v).map(
            (e) =>
              (e.issue ? "Review " : e.source === "WFH" ? "WFH " : "") +
              e.dir +
              " · " +
              time(e.at),
          );
          return (
            <button
              key={v}
              onClick={() => set(v)}
              className={
                (sel === v ? "picked " : "") +
                (v === day() ? "today " : "") +
                (v.slice(0, 7) !== sel.slice(0, 7) ? "dim" : "")
              }
            >
              <b>{Number(v.slice(-2))}</b>
              {info.slice(0, 2).map((n, i) => (
                <span key={i}>{n}</span>
              ))}
              {info.length > 2 && <small>+{info.length - 2}</small>}
              {!!info.length && <i />}
            </button>
          );
        })}
      </div>
      <div className="between">
        <h3>
          {dates(sel, { weekday: "long", month: "long", day: "numeric" })}
        </h3>
        <Btn
          onClick={() =>
            open("New request", { date: sel, kind: "Attendance correction" })
          }
        >
          Request correction
        </Btn>
      </div>
      {events(sel).length ? (
        events(sel).map((e) => (
          <p key={e.id}>
            {time(e.at)} · {e.source} · {e.dir} {e.issue}
          </p>
        ))
      ) : (
        <Empty>No recorded punches</Empty>
      )}
    </div>
  );
}
const weekLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function Calendar({ ctx = undefined } = {}) {
  const { d, open, go, pid, page } = use();
  const [sel, select] = useViewSetting(
      "calendarDate",
      page === "Calendar" && validDay(pid) ? pid : day(),
    ),
    [mode, change] = useViewSetting("calendarMode", "Month"),
    [mine, setMine] = useViewSetting("calendarMine", false),
    [project, setProject] = useViewSetting(
      "calendarProject" + (ctx?.key || ""),
      "",
    ),
    [expanded, toggle] = useViewSetting("overflow", []);
  const scope = project ? [project, ...descendants(d, project)] : null;
  const pool = [
    ...(ctx?.tasks || d.tasks),
    ...(d.shoots || []).filter((x) => !ctx || ctx.ids.includes(x.project)),
  ];
  const options = useCalendarTools(pool, sel, {
    project,
    mine,
    scope: scope || ctx?.ids,
    context: ctx?.key,
    defaultProject: ctx?.projects[0]?.id,
    resetScope() {
      setProject("");
      setMine(false);
      toggle([]);
    },
  });
  const tasks = pool.filter(
    (t) =>
      options.matches(t) &&
      begins(t) &&
      (!scope || scope.includes(t.project)) &&
      (!mine || responsible(t, options.plans?.[t.id], id)),
  );
  const weeks = weeksFor(sel, mode);
  const from = weeks[0][0],
    to = weeks.at(-1)[6],
    year = sel.slice(0, 4);
  const title =
    mode === "Day"
      ? dates(sel, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })
      : mode === "Year"
        ? year
        : mode === "Week"
          ? dates(from, {
              month: "short",
              day: "numeric",
              ...(from.slice(0, 4) !== to.slice(0, 4)
                ? { year: "numeric" }
                : {}),
            }) +
            " – " +
            dates(to, { month: "short", day: "numeric", year: "numeric" })
          : dates(sel, { month: "long", year: "numeric" });
  const jump = (key, view = mode) => {
    select(key);
    change(view);
    toggle([]);
  };
  const step = (n) => jump(shiftDate(sel, mode, n));
  const range = (t) =>
    begins(t) === ends(t)
      ? dates(begins(t))
      : dates(begins(t)) + " – " + dates(ends(t));
  const label = (t) =>
    t.title +
    " · " +
    pathOf(d, t.project) +
    " · " +
    range(t) +
    (t.phase === "Shoot"
      ? ""
      : " · " + taskStatus(t, pick(d.projects, t.project)?.done, day()));
  const tones = [
    "#655775",
    "#865a76",
    "#77859f",
    "#885f2c",
    "#965a65",
    "#596f55",
  ];
  const tone = (k) =>
    tones[
      Math.max(
        0,
        d.projects.findIndex((p) => p.id === k),
      ) % tones.length
    ];
  const detail = (t) =>
    t.id.startsWith("shoot/")
      ? go(...storyPage(d, t.project, "storyboard", t.shot, t.panel, t.flow))
      : open("Task details", { task: t.id });
  const today = day();
  const dayName = (v) =>
    dates(v, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  const markerNames = new Map();
  for (const marker of options.markers) {
    const labels = markerNames.get(marker.date) || [];
    labels.push(marker.title);
    markerNames.set(marker.date, labels);
  }
  const dateLabel = (date) =>
    [dayName(date), ...(markerNames.get(date) || [])].join(" · ");
  const visibleLabels = new Set();
  function week({ days, bars, rows }) {
    const k = days[0],
      all = expanded.includes(k),
      limit = mode === "Week" || all ? rows : Math.min(3, rows);
    const more = bars.filter((b) => b.lane >= limit);
    return (
      <div
        className={"scheduleWeek " + (mode === "Week" ? "fullWeek" : "")}
        key={k}
      >
        <div className="dateCells">
          {days.map((v) => (
            <button
              key={v}
              {...options.drop(v)}
              title={dateLabel(v)}
              aria-label={"Open " + dateLabel(v)}
              onClick={() => jump(v, "Day")}
              className={
                (today === v ? "now " : "") +
                (sel === v ? "chosen " : "") +
                (mode === "Month" && v.slice(0, 7) !== sel.slice(0, 7)
                  ? "outside"
                  : "")
              }
            >
              <span>{mode === "Week" ? dates(v) : Number(v.slice(-2))}</span>
              {markerNames.has(v) && (
                <i className="markerDot" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        <div className="scheduleBars">
          {bars
            .filter((b) => b.lane < limit)
            .map(({ task: t, left, right, lane, first, last }) => {
              const labelled = !visibleLabels.has(t.id);
              visibleLabels.add(t.id);
              const complete = pick(d.projects, t.project).done === t.phase;
              return (
                <button
                  key={t.id}
                  {...options.draggable(t)}
                  onClick={() => detail(t)}
                  title={label(t)}
                  aria-label={label(t)}
                  className={
                    "taskBar " +
                    (first ? "" : "continued ") +
                    (last ? "" : "continues ") +
                    (complete ? "finished" : "")
                  }
                  style={{
                    gridColumn: left + 1 + " / " + (right + 2),
                    gridRow: lane + 1,
                    "--accent": options.accent(t, tones, tone(t.project)),
                  }}
                >
                  {!first && <ChevronLeft size={12} />}
                  {t.phase === "Shoot" ? (
                    <Clapperboard size={12} />
                  ) : (
                    labelled && <TaskSymbol task={t} small decorative />
                  )}
                  {labelled ? <span>{t.title}</span> : <i />}
                  {!last && <ChevronRight size={12} />}
                </button>
              );
            })}
        </div>
        {(more.length > 0 || all) && (
          <button
            className="showTasks"
            onClick={() =>
              toggle(all ? expanded.filter((x) => x !== k) : [...expanded, k])
            }
          >
            {all ? "Show fewer" : "+" + more.length + " more this week"}
          </button>
        )}
      </div>
    );
  }
  function monthCard(index) {
    const key = year + "-" + String(index + 1).padStart(2, "0") + "-01";
    const days = weeksFor(key).flat(),
      prefix = key.slice(0, 7);
    const count = tasks.filter((t) =>
      intersects(t, key, addDays(shiftDate(key, "Month", 1), -1)),
    ).length;
    return (
      <section className="miniMonth panel" key={key}>
        <button className="between" onClick={() => jump(key, "Month")}>
          <h3>{dates(key, { month: "long" })}</h3>
          <small>{plural(count, d.shoots?.length ? "item" : "task")}</small>
        </button>
        <div>
          {weekLabels.map((n) => (
            <small key={n}>{n[0]}</small>
          ))}
          {days.map((v) =>
            v.slice(0, 7) !== prefix ? (
              <span key={v} />
            ) : (
              <button
                key={v}
                title={dateLabel(v)}
                aria-label={"Open " + dateLabel(v)}
                className={
                  (v === today ? "now " : "") +
                  (markerNames.has(v) || tasks.some((t) => intersects(t, v))
                    ? "occupied"
                    : "")
                }
                onClick={() => jump(v, "Day")}
              >
                {Number(v.slice(-2))}
              </button>
            ),
          )}
        </div>
      </section>
    );
  }
  const list = tasks
    .filter((t) => intersects(t, sel))
    .sort((a, b) => ends(a).localeCompare(ends(b)));
  return (
    <div className="scheduler">
      <Heading
        actions={
          !!d.projects.length && (
            <Btn
              icon={Plus}
              className="primary"
              onClick={() =>
                open("New task", {
                  date: sel,
                  project: project || ctx?.projects[0]?.id,
                })
              }
            >
              New task
            </Btn>
          )
        }
      >
        Calendar
      </Heading>
      <div className="scheduleTools">
        <div className="row">
          <Btn
            label={"Previous " + mode.toLowerCase()}
            icon={ChevronLeft}
            onClick={() => step(-1)}
          />
          <Btn onClick={() => jump(today)}>Today</Btn>
          <Btn
            label={"Next " + mode.toLowerCase()}
            icon={ChevronRight}
            onClick={() => step(1)}
          />
          <h2>{title}</h2>
        </div>
        <div className="viewSwitch">
          {["Day", "Week", "Month", "Year"].map((n) => (
            <button
              key={n}
              aria-pressed={n === mode}
              onClick={() => jump(sel, n)}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="scheduleFilter">
        <Select
          first="All projects"
          label="Calendar project"
          options={(ctx?.projects || d.projects).map((p) => [p.id, p.path])}
          value={project}
          onChange={setProject}
        />
        <Toggle label="My tasks" on={mine} toggle={() => setMine(!mine)} />
        <small>Asia/Dhaka</small>
      </div>
      {options.controls}
      {mode === "Year" ? (
        <div className="yearGrid">
          {Array.from({ length: 12 }, (_, i) => monthCard(i))}
        </div>
      ) : mode === "Day" ? (
        <section className="panel dayAgenda">
          {list.map((t) => (
            <div
              className="agendaEntry locationRow"
              key={t.id}
              style={{ "--accent": options.accent(t, tones, tone(t.project)) }}
            >
              <div>
                <button
                  className="recordLink"
                  {...options.draggable(t)}
                  onClick={() => detail(t)}
                >
                  <strong>
                    {t.phase !== "Shoot" && <TaskSymbol task={t} small />}
                    {t.title}
                  </strong>
                </button>
                <small>
                  <ProjectLocation project={t.project} /> · {range(t)}
                </small>
              </div>
              <Badge value={t.phase} />
              {t.owner ? (
                <Avatar link u={t.owner} s={21} />
              ) : (
                <Clapperboard size={18} />
              )}
            </div>
          ))}
          {!list.length && <Empty>No scheduled work on this day.</Empty>}
        </section>
      ) : (
        <section className="panel scheduleGrid">
          <div className="dayLabels">
            {weekLabels.map((n) => (
              <small key={n}>{n}</small>
            ))}
          </div>
          {schedule(tasks, weeks, (t) =>
            Number(pick(d.projects, t.project).done === t.phase),
          ).map(week)}
        </section>
      )}
    </div>
  );
}
function Attendance() {
  const { d, send, now, offline, busy, open, go, remote } = use(),
    [tab, set] = useViewSetting("attendanceTab", "My attendance");
  const monitorTab = d.rights.includes("attendance") && tab !== "My attendance";
  const [team, updateTeam] = useState(null);
  const [retryMonitor, tryAgain] = useState(0);
  const [period, setPeriod]=useState(null), admin=!!d.admin;
  const endDate=period?.end || d.attendance?.work_date || day();
  const startDate=period?.start || addDays(endDate,-29);
  useEffect(() => {
    if (!process.env.KHP_AUTH || !monitorTab) return;
    const controller = new AbortController();
    const { signal } = controller;
    updateTeam(null);
    remote.attendanceMonitor(tab, d.attendance.work_date, signal, admin, {start:startDate,end:endDate}).then(result => {
      if (!signal.aborted) updateTeam({ ...result, tab });
    }).catch(error => {
      if (!signal.aborted) updateTeam({ error:remote.problem(error), tab });
    });
    return () => controller.abort();
  }, [remote, monitorTab, tab, d.attendance?.work_date, retryMonitor, admin, startDate, endDate]);
  const staff = process.env.KHP_AUTH ? team : d;
  const e = current(d, id),
    active = e?.dir === "IN",
    first = active
      ? e
      : day(e?.at || 0) === day()
        ? d.events
            .filter((x) => x.user === id && x.dir === "IN" && !x.issue)
            .at(-1)
        : null;
  const key = "pending-" + id,
    [pending, push] = useState(process.env.KHP_AUTH ? null : JSON.parse(localStorage.getItem(key) || "null"));
  const check = async () => {
    const job = pending || {
      op: "wfh",
      dir: active ? "OUT" : "IN",
      key: crypto.randomUUID(),
    };
    if (!process.env.KHP_AUTH) localStorage.setItem(key, JSON.stringify(job));
    push(job);
    const clear = () => {
      if (!process.env.KHP_AUTH) localStorage.removeItem(key);
      push(null);
    };
    const accepted = await send(
      job,
      job.dir === "IN" ? "Checked in · WFH" : "Checked out · WFH",
      null,
      job.key,
      clear,
    );
    if (accepted) clear();
  };
  const diff = first
    ? Math.floor(((active ? now : e.at) - first.at) / 60000)
    : 0;
  const mode = workMode(d, id);
  const late = d.delayed || !!(d.syncDue && now >= d.syncDue);
  const problem = late && workMode(d, id) === "Studio";
  return (
    <>
      <Heading
        sub="Studio work date · Asia/Dhaka"
        actions={
          me.mode !== "Remote" && (
            <>
              <Btn icon={ClipboardList} onClick={() => go("Reports")}>
                Reports & requests
              </Btn>
              <Btn
                icon={CalendarDays}
                onClick={() => open("New request", { kind: "Leave" })}
              >
                Request leave
              </Btn>
            </>
          )
        }
      >
        Attendance
      </Heading>
      {d.rights.includes("attendance") && (
        <Tabs
          values={["My attendance", "On shift", "Sync status"]}
          active={tab}
          set={set}
        />
      )}
      {process.env.KHP_AUTH && monitorTab && team?.tab !== tab ? (
        <p role="status">Loading attendance…</p>
      ) : process.env.KHP_AUTH && monitorTab && team?.error ? (
        <div className="panel box section">
          <p role="alert">{team.error}</p>
          <Btn onClick={() => tryAgain(n => n + 1)}>Retry</Btn>
        </div>
      ) : d.rights.includes("attendance") && tab === "On shift" ? (
        <div className="panel box section">
          <h2>Who’s on shift</h2>
          {late && (
            <p>Device updates are delayed. Showing last confirmed records.</p>
          )}
          {!Object.keys(people).some(
            (u) => people[u].active && status(staff, u) === "On shift",
          ) && <Empty>No one is currently on shift.</Empty>}
          {Object.keys(people)
            .filter((u) => people[u].active && status(staff, u) === "On shift")
            .map((u) => (
              <div className="item" key={u}>
                <Avatar link u={u} />
                <MemberLink u={u} />
                <small>
                  {workMode(staff, u)} · Since {time(current(staff, u).at)}
                </small>
              </div>
            ))}
        </div>
      ) : d.rights.includes("attendance") && tab === "Sync status" ? (
        <SyncPanel monitor={team} range={{start:startDate,end:endDate}} setRange={setPeriod} reload={()=>tryAgain(n=>n+1)} />
      ) : me.mode === "Remote" ? (
        <Empty>Attendance not required for your engagement.</Empty>
      ) : (
        <>
          <div className="panel box session section">
            <div className="between wrap">
              <div>
                <small>
                  {dates(day(), {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}{" "}
                  · {mode}
                </small>
                <h2>
                  {pending
                    ? (pending.dir === "IN" ? "Check-in" : "Check-out") +
                      " pending"
                    : status(d, id)}
                </h2>
                <p>
                  {offline
                    ? "Offline · Last confirmed record"
                    : problem
                      ? "Updates delayed · Last confirmed record"
                      : process.env.KHP_AUTH && !d.attendance.contract
                        ? "No work mode is in effect today."
                      : mode === "Studio"
                        ? process.env.KHP_AUTH || d.deployed
                          ? d.syncEnabled
                            ? "Studio reader"
                            : "Studio reader sync is disabled"
                          : "Automatic sync · Sample device"
                        : "App attendance"}
                  {e
                    ? " · " +
                      (e.dir === "IN" ? "In " : "Out ") +
                      (day(e.at) === day() ? "" : dates(e.at) + " ") +
                      time(e.at)
                    : ""}
                </p>
              </div>
              {(!active || mode === "WFH" || pending) && (
                <Btn
                  className="primary"
                  disabled={busy || offline || (process.env.KHP_AUTH && !d.attendance.action)}
                  icon={Clock}
                  onClick={check}
                >
                  {pending
                    ? "Reconcile pending"
                    : active
                      ? "Check out"
                      : "Check in from home"}
                </Btn>
              )}
            </div>
            {status(d, id) === "Missing check-out" && (
              <div className="shiftReason">
                <div>
                  <strong>Shift open for over 16 hours</strong>
                  <p>
                    {mode === "Studio" ? "The studio reader" : "The app"}{" "}
                    recorded a check-in on {dates(day(e.at))} at {time(e.at)}{" "}
                    but no check-out.{" "}
                    {mode === "Studio"
                      ? "If you already left, request a correction."
                      : "Check out if you are finishing now."}
                  </p>
                </div>
                <Btn
                  onClick={() =>
                    open("New request", {
                      date: day(e.at),
                      kind: "Attendance correction",
                    })
                  }
                >
                  Correct this shift
                </Btn>
              </div>
            )}
            {!active && (
              <p>
                Checking in through KHP Portal always records work from home
                (WFH).{" "}
                {process.env.KHP_AUTH || d.deployed
                  ? !d.syncEnabled
                    ? "Ask your manager about recording studio hours."
                    : "Studio punches sync every five minutes."
                  : "This preview uses sample studio punches."}
              </p>
            )}
            {first && (
              <div className="metrics">
                {[
                  ["Check-in", time(first.at)],
                  ["Check-out", active ? "—" : time(e.at)],
                  [
                    active ? "Elapsed" : "Duration",
                    status(d, id) === "Missing check-out"
                      ? "—"
                      : Math.floor(diff / 60) + "h " + (diff % 60) + "m",
                  ],
                ].map(([n, v]) => (
                  <div key={n}>
                    <small>{n}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
          <AttendanceMonth />
        </>
      )}
    </>
  );
}
function Divisions() {
  return (
    <DivisionsPage TaskList={TaskList} Calendar={Calendar} Thread={Thread} />
  );
}
function Profile() {
  return <AccountPage TaskList={TaskList} />;
}
function Lab() {
  const { d, send } = use(),
    [who, set] = useState(
      Object.keys(people).find(
        (k) => people[k].active && people[k].mode !== "Remote",
      ) || id,
    );
  const last = d.events.filter((x) => x.user === who).at(-1);
  return (
    <>
      <Heading sub="Choose a sample account to enter Projects.">
        Local preview
      </Heading>
      <div className="panel box">
        {Object.entries(people)
          .filter(([, x]) => x.active)
          .map(([u, x]) => (
            <a key={u} className="item" href={"/?as=" + u}>
              <Avatar u={u} />
              {x.name}
              <small>
                {x.role} · {x.mode}
              </small>
              <ArrowRight size={16} />
            </a>
          ))}
      </div>
      {d.admin && (
        <div className="panel box section">
          <h2>Simulate a local studio punch</h2>
          <p>
            Events stay on this computer. Open the same account in another tab
            to watch it update.
          </p>
          <div className="toolbar">
            <Select
              options={Object.keys(people)
                .filter((u) => people[u].active && people[u].mode !== "Remote")
                .map((k) => [k, name(k)])}
              value={who}
              onChange={set}
            />
            {["IN", "OUT"].map((dir) => (
              <Btn
                key={dir}
                onClick={() =>
                  send(
                    { op: "device", user: who, dir, key: crypto.randomUUID() },
                    "Sample punch received",
                  )
                }
              >
                {dir}
              </Btn>
            ))}
            <Btn
              disabled={!last}
              onClick={() =>
                send(
                  { op: "device", user: who, dir: last.dir, key: last.id },
                  "Duplicate ignored",
                )
              }
            >
              Replay last
            </Btn>
            <Btn onClick={() => send({ op: "delay" })}>
              {d.delayed ? "Restore feed" : "Show delayed feed"}
            </Btn>
          </div>
          <p>
            <MemberLink u={who} /> · {status(d, who)} · {last?.issue || last?.dir}
          </p>
        </div>
      )}
    </>
  );
}
function Toast() {
  const { toast } = use();
  return (
    toast && (
      <div role="status" className="toast">
        {toast}
      </div>
    )
  );
}
function Dialog() {
  const { modal: m, go, show, d, busy, remote } = use(),
    ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const previous = document.activeElement;
    el.showModal();
    const field = el.querySelector(
      "input:not([disabled],[hidden],[type=hidden],[type=file]),textarea:not([disabled]),select:not([disabled])",
    );
    if (field instanceof HTMLElement) field.focus({ preventScroll: true });
    return () => {
      el.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  let Form =
    {
      Notifications: Alerts,
      "Send feedback": Feedback,
      "Resource destination": ResourceDestination,
      "Display settings": DeskPreferences,
      "Workspace data": WorkspaceData,
      "Adjust score": ScoreForm,
      "Rate performance": ScoreForm,
      "Production plan": PlanTask,
      "Request a change": ChangeRequest,
      "Review production request": ReviewRequest,
      "Cutroom task file": TaskImport,
      "Quick capture": Capture,
      "Personal board": BoardEdit,
      "Board card": CardEdit,
      "Calendar marker": Marker,
      Reschedule: Reschedule,
      "Project links": ProjectLinks,
      "Link from Library": ProjectLibrary,
      "Project discussion": ProjectDiscussion,
      "Review changes": ConfirmAdmin,
      "Review undo": process.env.KHP_AUTH ? remote.TaskUndo : null,
      Replies: Replies,
      "Manage phases": Phases,
      "Edit task": TaskForm,
      "New task": TaskForm,
      Upload: UploadForm,
      "File details": Preview,
      "New request": NewRequest,
      "Submit delivery": DeliveryForm,
      "Final approval": DeliveryForm,
      "Request changes": DeliveryForm,
      "Review extension": ExtensionForm,
      "Request extension": ExtensionForm,
      "Extend deadline": ExtensionForm,
      "Withdraw extension": ExtensionForm,
      "Change password": process.env.KHP_AUTH ? remote.Security : SecurityForm,
      "Set password": process.env.KHP_AUTH ? remote.Security : SecurityForm,
      "Sign out": Logout,
      "Project options": ProjectOptions,
      "Request sync": ReaderForm,
      "Assign PIN": ReaderForm,
      "Edit assignment": ReaderForm,
      "Review punch": ReaderForm,
      "Edit profile": EditProfile,
      "New entry": JournalForm,
      "Void entry": JournalForm,
      "Work hours": ShiftForm,
      "Project expenses": process.env.KHP_AUTH ? remote.Expenses : Expenses,
      "Restore project": RestoreProject,
      "New project": process.env.KHP_AUTH ? remote.NewProject : NewProject,
      "New subproject": process.env.KHP_AUTH ? remote.NewProject : NewProject,
      "Project settings": process.env.KHP_AUTH ? remote.ProjectSettings : ProjectSetup,
      "Division settings": ProjectSetup,
      "New team": TeamForm,
      "Edit team": TeamForm,
      "New module": NewModule,
      "New canvas": NewCanvas,
      "Canvas tasks": CanvasTasks,
      "Messages": EditorMessages,
      "Module details": ModuleDetails,
      "Item details": EntryForm,
      "Add to directory": EntryForm,
      "Plan production tasks": Planner,
      "Edit access": process.env.KHP_AUTH ? remote.Members : ProjectAccess,
      "View access": process.env.KHP_AUTH ? remote.Members : ProjectAccess,
    }[m.type] || Missing;
  if (
    (m.space && !d.spaces[m.space]) ||
    (m.project && !pick(d.projects, m.project)) ||
    (m.file && !pick(d.files, m.file)) ||
    (m.task && !pick(d.tasks, m.task))
  )
    Form = Missing;
  return (
    <dialog
      className={
        [
          "Project links",
          "Link from Library",
          "Cutroom task file",
          "New module",
          "Messages",
        ].includes(m.type)
          ? "prodDialog"
          : undefined
      }
      aria-labelledby="portal-dialog-title"
      ref={ref}
      onCancel={() => show(null)}
      onClick={(e) => {
        if (e.target === ref.current) show(null);
      }}
    >
      <div className={m.type === "Messages" ? "modal editorInbox" : "modal"}>
        <div className="between modhead">
          <h2 id="portal-dialog-title">{m.type === "New module" && m.family
              ? m.individual ? "New file" : "New " + m.family
              : m.type === "Module details" ? "Details" : m.type === "New module" ? "New creative file" : m.type}</h2>
          {m.type === "Notifications" && (
            <Btn
              className="ghost allNotifications"
              onClick={() => go("Notifications")}
            >
              View all notifications
              <ChevronRight size={14} />
            </Btn>
          )}
          <Btn
            className="ghost"
            icon={X}
            label="Close"
            onClick={() => show(null)}
          />
        </div>
        <Form />
        <Toast />
        {busy && <progress />}
      </div>
    </dialog>
  );
}
function Feedback() {
  const { d, show, pid, go } = use();
  const [to, choose] = useState(pick(d.projects, pid)?.id || "");
  const options = [
    ...d.projects.map((p) => [p.id, p.path]),
    ...d.teams.map((t) => ["team:" + t.id, "# " + t.name]),
    ...d.contacts
      .filter((k) => k !== id)
      .map((k) => ["dm:" + [id, k].sort().join(":"), name(k)]),
  ];
  return (
    <div className="stack">
      <Field label="Send to">
        <Select
          label="Send to"
          first="Choose a project, team or person"
          options={options}
          value={to}
          onChange={choose}
        />
      </Field>
      <p>
        Use the camera to record a voice note, draw a sketch or crop a
        screenshot. Attachments go into the selected shared project.
      </p>
      {options.some(([k]) => k === to) && (
        <div key={to}>
          <Composer
            target={to}
            submitted={() => {
              show(null);
              go("Messages", to);
            }}
          />
        </div>
      )}
    </div>
  );
}
function Replies() {
  const { d, modal } = use(),
    m = pick(d.posts, modal.post);
  return m ? (
    <Thread ids={[m.project]} target={m.project} parent={m.parent || m.id} focusPost={modal.focusPost || m.id} />
  ) : (
    <Missing />
  );
}
function usePortalSearch(d, go, remote, say, request) {
  const [query, setQuery] = useState(""),
    [active, setActive] = useState(-1),
    [expanded, setExpanded] = useState(false);
  const input = useRef(null),
    list = useRef(null);
  const [found, resultsFor] = useState(null);
  const text = query.trim();
  useEffect(() => {
    if (!process.env.KHP_AUTH) return;
    resultsFor(null);
    if (!d || !text || text.length > 120) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      remote.search(text,controller.signal).then(rows => {
        if (!controller.signal.aborted) resultsFor({ text, rows });
      }).catch(() => {
        if (!controller.signal.aborted) resultsFor({ text, rows:[], failed:true });
      });
    }, 180);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [text,d?.route]);
  const rows = React.useMemo(() => {
    const local = searchPortal(d, query);
    if (!process.env.KHP_AUTH || found?.text !== text) return local;
    const identity = r => r.kind + "/" + r.route.at(-1);
    const visible = new Set(local.map(identity));
    return [...local, ...found.rows.filter(row => !visible.has(identity(row)))];
  }, [d,query,found]);
  const visible = !!query.trim();
  const focus = () => {
    setExpanded(true);
    input.current?.focus();
    input.current?.select();
  };
  const clear = () => {
    setQuery("");
    setActive(-1);
    setExpanded(false);
    input.current?.blur();
  };
  const select = (row) => {
    if (row) {
      clear();
      if (process.env.KHP_AUTH && row.fromSearch && row.route[0]==="Projects") {
        const signal=request.current.signal;
        remote.resolveProject(row.route[1],signal).then(link=>{
          if(!signal.aborted) {
            if(link?.kind==="project")go("Projects",link.id);
            else say("This project is no longer available.");
          }
        }).catch(error=>{if(!signal.aborted)say(remote.problem(error));});
        return;
      }
      if (process.env.KHP_AUTH && row.route[0] === "Tasks") {
        const signal = request.current.signal;
        remote.task(row.route[1],signal).then(task => {
          if (signal.aborted) return;
          if (task.project_id) go("Projects",task.project_id,"Task",task.id);
          else go("My tasks");
        }).catch(error => { if (!signal.aborted) say(remote.problem(error)); });
        return;
      }
      const [type, , key, selection] = row.route;
      const board = !selection && tools.includes(type) && pick(d.boards, key);
      go(...(board ? boardRoute(board, savedTool(d, board)) : row.route));
    }
  };
  useEffect(() => {
    function leave(e) {
      if (!e.target.closest?.(".lookup,.results")) clear();
    }
    function keys(e) {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape" && input.current === document.activeElement) {
        e.preventDefault();
        clear();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        focus();
      }
    }
    document.addEventListener("click", leave);
    document.addEventListener("focusin", leave);
    window.addEventListener("keydown", keys);
    window.addEventListener("hashchange", clear);
    return () => {
      document.removeEventListener("click", leave);
      document.removeEventListener("focusin", leave);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("hashchange", clear);
    };
  }, []);
  useEffect(() => {
    if (active >= 0)
      list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  function keydown(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Tab") {
      setQuery("");
      setExpanded(false);
      setActive(-1);
      return;
    }
    if (!rows.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive(
        e.key === "ArrowDown"
          ? (active + 1) % rows.length
          : active <= 0
            ? rows.length - 1
            : active - 1,
      );
    }
    if (e.key === "Enter") {
      e.preventDefault();
      select(rows[active] || rows[0]);
    }
  }
  const icons = {
    Project: Folder,
    Taskboard: Columns3,
    Team: Users,
    Directory: Folder,
    Comment: MessageCircle,
    Request: ClipboardList,
    Task: CheckSquare,
    File,
    Message: MessageSquare,
    Reply: MessageCircle,
    Moodboard: Palette,
    Cutroom: BookOpen,
    SceneFlow: Clapperboard,
  };
  const field = (
    <div
      className={"lookup search" + (expanded ? " searching" : "")}
      onClick={(e) => {
        if (!e.target.closest("button")) focus();
      }}
    >
      <button
        aria-label="Search"
        className="startSearch"
        onClick={focus}
        tabIndex={-1}
      >
        <Search size={16} />
      </button>
      <input
        ref={input}
        aria-label="Search projects, members and work"
        role="searchbox"
        placeholder="Search projects, members…"
        autoComplete="off"
        spellCheck={false}
        onFocus={() => setExpanded(true)}
        aria-controls={visible ? "matches" : undefined}
        aria-activedescendant={
          visible && rows[active] ? "match-" + active : undefined
        }
        value={query}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(-1);
          if (list.current) list.current.scrollTop = 0;
        }}
        onKeyDown={keydown}
      />
      {expanded ? (
        <button
          className="exitSearch"
          aria-label="Clear search"
          onClick={clear}
        >
          <X size={16} />
        </button>
      ) : (
        <kbd>Ctrl K</kbd>
      )}
    </div>
  );
  const results = visible && (
    <section className="results" aria-label="Search results">
      <div id="matches" ref={list} role="listbox" aria-label="Search matches">
        {rows.map((r, i) => {
          const Icon = icons[r.kind] || Folder;
          return (
            <button
              key={r.route.join("/") + i}
              type="button"
              id={"match-" + i}
              role="option"
              aria-selected={active === i}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(r)}
            >
              {r.person ? <Avatar u={r.person} s={21} /> : <Icon size={17} />}
              <span>
                <strong>{r.name}</strong>
                <small>
                  {r.kind==="Moodboard" && pick(d.boards,r.route[2])?.canvas?"Canvas":moduleLabel(r.kind)}
                  {r.detail && " · " + r.detail}
                </small>
              </span>
              <ChevronRight size={15} />
            </button>
          );
        })}
      </div>
      {!rows.length && (
        <p role="status">{process.env.KHP_AUTH && text.length <= 120 && !found ? "Searching…" :
          found?.failed ? "Search is unavailable. Try again." : "No matches. Try a shorter name or a folder path."}</p>
      )}
    </section>
  );
  return { field, results };
}

// Search destinations stay in the workspace so browser Back returns to the prior page.
function RecordPage() {
  const state = use(),
    { d, tab, pid, sub, anchor, go } = state;
  const [revision] = useState(d.contentRev);
  const project = pick(d.projects, pid);
  const info = {
    File: [
      Preview,
      { file: sub },
      ["Projects", pid, "Files"],
      pick(d.files, sub)?.project === pid,
    ],
    Discussion: [
      Replies,
      { post: sub },
      ["Messages", pid],
      pick(d.posts, sub)?.project === pid,
    ],
  }[tab];
  if (!info?.[3]) return <Missing />;
  const [Form, props, back] = info;
  const exit = () => go(...back);
  if (tab === "File" && anchor.includes("~")) {
    const [v, area, board, image] = anchor.split("~");
    const source = process.env.KHP_AUTH && board && image ? {board,image} : undefined;
    if (source && !d.boards.some(b => b.id === board && b.project === pid &&
      b.images?.some(i => i.image === image && i.file === sub && i.version === Number(v)))) return <Missing />;
    return (
      <ctx.Provider
        value={{
          ...state,
          modal: { file: sub, v: Number(v), area, source },
          show: exit,
        }}
      >
        <PictureEditor key={sub + anchor} embedded />
      </ctx.Provider>
    );
  }
  return (
    <ctx.Provider
      value={{
        ...state,
        modal: { ...props, revision },
        show: exit,
        send: (a, msg, blob, request, cb) =>
          state.send(a, msg, blob, request, cb, revision),
      }}
    >
      <div className="recordPage">
        <div className="between">
          <h1>{tab}</h1>
          <Btn icon={ChevronLeft} onClick={exit}>
            {project?.name || back[0]}
          </Btn>
        </div>
        <section className="panel box">
          <Form />
        </section>
      </div>
    </ctx.Provider>
  );
}
function RestoreProject() {
  const { d, send, modal, go, remote } = use(),
    p = pick(d.recycle, modal.restore);
  const [proposal, review] = useState(null);
  if (!p) return <Missing />;
  if (process.env.KHP_AUTH && proposal) return <remote.ProjectReview proposal={proposal} back={() => review(null)} />;
  return (
    <div className="stack">
      <p>
        Restore {p.name}, all its subprojects and their previous access
        settings?
      </p>
      <Btn
        className="primary"
        onClick={async () => {
          if (process.env.KHP_AUTH) return review({kind:"restore",project_id:p.id,
            parent_id:p.parent_id, name:p.name, base_version:p.version});
          if (
            await send(
              { op: "recycle", project: p.id, restore: true },
              "Restored",
            )
          )
            go("Projects", p.id);
        }}
      >
        Restore project
      </Btn>
    </div>
  );
}
function Phases() {
  const { d, modal, show, send, remote, refresh } = use(),
    p = pick(d.projects, modal.project);
  const [rows, set] = useState(
      p.phases.map((old) => ({ old, name: old, key: old })),
    ),
    [done, finish] = useState(p.done),
    [move, map] = useState({});
  const [workflow, setWorkflow] = useState(null);
  const [error, warn] = useState("");
  useEffect(() => {
    if (!process.env.KHP_AUTH) return;
    const request = new AbortController();
    const { signal } = request;
    remote.workflow(p.id, signal).then(board => {
      if (signal.aborted) return;
      set(board.phases.map(({label}) => ({ old: label, name: label, key: label })));
      finish(board.phases.find(col => col.finish).label);
      setWorkflow(board);
    }).catch(e => { if (!signal.aborted) warn(remote.problem(e)); });
    return () => request.abort();
  }, [remote, p.id]);
  if (error) return <p role="alert">{error}</p>;
  if (process.env.KHP_AUTH && !workflow) return <p role="status">Loading phases…</p>;
  const count = ph => workflow ? workflow.phases.find(col => col.label === ph).tasks :
    d.tasks.filter(t => t.project === p.id && t.phase === ph).length;
  const removed = (workflow ? workflow.phases.map(col => col.label) : p.phases).filter(
    ph => !rows.some(r => r.old === ph) && count(ph),
  );
  const swap = (a, b) => {
    const next = rows.slice();
    [next[a], next[b]] = [next[b], next[a]];
    set(next);
  };
  return (
    <div className="stack">
      <p>
        <ProjectLocation project={p.id} /> · Select the phase that counts toward
        completion.
      </p>
      {rows.map(({ key, name }, i) => (
        <div className="row" key={key}>
          <input
            type="radio"
            name="done"
            aria-label={"Completion phase " + name}
            checked={key === done}
            onChange={() => finish(key)}
          />
          <input
            value={name}
            aria-label={"Phase " + (i + 1)}
            onChange={(e) =>
              set(
                rows.map((r) =>
                  r.key === key ? { ...r, name: e.target.value } : r,
                ),
              )
            }
          />
          <Btn
            icon={ArrowUp}
            label="Move up"
            disabled={!i}
            onClick={() => swap(i, i - 1)}
          />
          <Btn
            icon={ArrowDown}
            label="Move down"
            disabled={i === rows.length - 1}
            onClick={() => swap(i, i + 1)}
          />
          <Btn
            icon={Trash2}
            label="Remove phase"
            onClick={() => set(rows.filter((r) => r.key !== key))}
          />
        </div>
      ))}
      <Btn
        icon={Plus}
        onClick={() => set([...rows, { key: crypto.randomUUID(), name: "" }])}
      >
        Add phase
      </Btn>
      {removed.map((ph) => (
        <Field
          key={ph}
          label={
            "Move " +
            plural(
              count(ph),
              "task",
            ) +
            " from " +
            ph +
            " to"
          }
        >
          <Select
            first="Choose destination"
            options={unique(rows.map((r) => r.name.trim()).filter(Boolean))}
            value={move[ph]}
            onChange={(v) => map({ ...move, [ph]: v })}
          />
        </Field>
      ))}
      <Btn
        className="primary"
        onClick={async () => {
          if (
            await send(
              {
                op: "phases",
                ...(process.env.KHP_AUTH ? {workflow} : {}),
                project: p.id,
                rows,
                done: rows.find((r) => r.key === done)?.name.trim(),
                move,
              },
              "Workflow saved",
            )
          ) {
            show(null);
            if (process.env.KHP_AUTH) refresh();
          }
        }}
      >
        Save changes
      </Btn>
    </div>
  );
}
function TaskForm() {
  const { d, modal: m, send, show, open, go, desk, busy } = use(),
    t = pick(d.tasks, m.task);
  const draft = desk.local.drafts?.[m.draftId];
  const previousPlan =
    (t && desk.local.plans?.[t.id]) || draft?.plan;
  const studio = !!d.browserDemo && !!(t?.studioId || Array.isArray(t?.studioAssignees) ||
    t?.studioSupervisor !== undefined);
  const allowUnassigned = studio && manager && d.browserDemo && !t.owner;
  const [supervisor, assignSupervisor] = useState(
    t?.studioSupervisor ?? previousPlan?.supervisor ?? "",
  );
  const [others, setOthers] = useState(() =>
    (t?.studioAssignees || []).filter((k) => k !== t.owner),
  );
  const division = pick(d.teams, m.division);
  const eligible = (p) =>
    p.participants.filter(
      (k) =>
        (manager || k === id) && (!division || division.members.includes(k)),
    );
  const projectChoices = division
    ? d.projects.filter(
        (x) => division.projects.includes(x.id) && eligible(x).length,
      )
    : d.projects;
  const [a, set] = useState({
    ...{
      project: m.project || projectChoices[0]?.id,
      title: m.title || "",
      description: m.description || "",
      references: (t && d.taskReferences?.[t.id]) || m.references || [],
      priority: "Normal",
      phase: m.phase || "",
      owner:
        m.owner ||
        (division && projectChoices.length
          ? eligible(projectChoices[0])[0]
          : id),
      start: m.start || "",
      due: m.date || "",
      file: m.file || "",
      version: m.v,
      checks: [],
      blocked: "",
    },
    ...t,
    ...(process.env.KHP_AUTH && t?.record?.checklist ? {
      checks:t.record.checklist.map(item=>[item.label,!!item.checked_at,item.id]),
    }:{}),
  });
  const p = pick(d.projects, a.project),
    file = pick(d.files, a.file),
    [check, type] = useState(""),
    request = useRef(process.env.KHP_AUTH ? crypto.randomUUID() : m.draftId || messageTaskKey(m.sourcePost));
  const put = (x) => set({ ...a, ...x }),
    lock = !!t && !manager && t.owner !== id;
  const input = (k, kind = "text") => (
    <input
      type={kind}
      value={a[k]}
      required={k === "title"}
      onChange={(e) => put({ [k]: e.target.value })}
    />
  );
  const phase = a.phase || p?.phases[0];
  if (!p || (m.task && !t) || (m.draftId && !draft)) return <Missing />;
  const source = m.sourcePost && messageTaskFields(d, m.sourcePost);
  if (m.sourcePost && (!source || source.project !== p.id ||
      source.parentTask !== m.parentTask)) return <Missing />;
  const projectLead = d.spaces["p:" + p.id]?.settings.supervisor;
  const supervisors = studio
    ? p.participants
    : supervisorKeys(p, a.owner, projectLead);
  const chosen = supervisors.includes(supervisor) ? supervisor : "";
  const studioValues = (studio || process.env.KHP_AUTH) && studioAssignments(p, a.owner, others, chosen);
  const coOwners = studioValues?.studioAssignees?.slice(1);
  const personOption = (k) => [
    k,
    name(k),
    [d.people[k]?.role, d.people[k]?.team].filter(Boolean).join(" · "),
  ];
  const ownerOptions = (division ? eligible(p) : users(p))
    .filter((k) =>
      (manager || k === a.owner) &&
      (!a.group || pick(d.spaces["p:" + p.id].groups, a.group)?.members.includes(k)))
    .map(personOption);
  if (allowUnassigned) ownerOptions.unshift(["", "Unassigned", ""]);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await send(
          {
            ...a,
            ...studioValues,
            phase,
            op: "task",
            task: t?.id,
            checks: check.trim()
              ? [...a.checks, [check.trim(), false]]
              : a.checks,
            requestKey: request.current,
            ...(process.env.KHP_AUTH ? { parentTask: m.parentTask, sourcePost: m.sourcePost, draftId: m.draftId } : {}),
          },
          t ? "Saved changes" : "Task created",
          null,
          request.current,
        );
        if (result) {
          show(null);
          const created =
            !t && result.tasks.find((x) => x.requestKey === request.current);
          const patch = {};
          if (!process.env.KHP_AUTH && !studio && chosen !== (previousPlan?.supervisor || ""))
            patch.supervisor = chosen;
          if (!process.env.KHP_AUTH && created && m.parentTask) patch.parent = m.parentTask;
          if (!process.env.KHP_AUTH && created && m.draftId)
            await desk.consumeDraft(m.draftId, created, patch);
          else if ((created || t) && Object.keys(patch).length) {
            await desk.put(
              "plans",
              (created || t).id,
              { ...previousPlan, ...patch },
              "task plan",
            );
          }
          if (created) go(...taskRoute(created));
        }
      }}
    >
      <fieldset className="stack" disabled={lock || busy}>
        {source && (
          <small>
            Linked to the original project message
            {source.parentTask && " under " + pick(d.tasks, source.parentTask)?.title}.
          </small>
        )}
        {draft?.privateMessage && (
          <small>
            Project members can see the task you assign. Enter a public title.
            The original conversation stays private.
          </small>
        )}
        <Field label="Project">
          {t ||
          m.references?.length ||
          m.sourcePost ||
          m.parentTask ||
          desk.local.drafts?.[m.draftId]?.plan ? (
            <strong>
              <ProjectLocation project={p.id} />
            </strong>
          ) : (
            <TaskPicker
              label="Project"
              placeholder="Search projects"
              options={projectChoices.map((x) => [x.id, x.path])}
              value={p.id}
              onChange={(project) => {
                if (project === p.id) return;
                assignSupervisor("");
                put({
                  project,
                  phase: "",
                  department: "",
                  group: "",
                  owner: division ? eligible(pick(d.projects, project))[0] : id,
                  file: "",
                  version: null,
                  references: [],
                });
              }}
            />
          )}
        </Field>
        {!phase && (
          <p>
            Set up phases before adding a task.{" "}
            {manager ? (
              <Btn onClick={() => open("Manage phases", { project: p.id })}>
                Manage phases
              </Btn>
            ) : (
              "Ask an Executive or Admin to configure this project."
            )}
          </p>
        )}
        <Field label="Task title">{input("title")}</Field>
        {!!(
          !division &&
          (d.spaces["p:" + p.id].settings.departments?.length ||
            d.spaces["p:" + p.id].groups.length ||
            a.department)
        ) && (
          <div className="fields">
            <Field label="Production department">
              <Select
                first="Use assignee’s department"
                options={unique(
                  [
                    ...(d.spaces["p:" + p.id].settings.departments || []),
                    a.department,
                  ].filter(Boolean),
                )}
                value={a.department}
                onChange={(department) => put({ department })}
              />
            </Field>
            <Field label="Team">
              <Select
                first="All members"
                options={d.spaces["p:" + p.id].groups
                  .filter((g) => g.visible || g.id === a.group)
                  .map((g) => [g.id, g.name])}
                value={a.group}
                onChange={(group) => {
                  const team = pick(d.spaces["p:" + p.id].groups, group);
                  put({
                    group,
                    owner:
                      manager &&
                      team?.members.length &&
                      !team.members.includes(a.owner)
                        ? team.lead || team.members[0]
                        : a.owner,
                  });
                }}
              />
            </Field>
          </div>
        )}
        <div className="fields">
          <Field label="Assignee">
            <TaskPicker
              people
              label="Assignee"
              placeholder="Search members"
              options={ownerOptions}
              value={a.owner}
              onChange={(owner) => {
                if (!studio && owner === supervisor) assignSupervisor("");
                put({ owner });
              }}
            />
          </Field>
          <Field label="Supervisor">
            <TaskPicker
              people
              label="Supervisor"
              placeholder="Search supervisors"
              options={[
                [
                  "",
                  supervisors.includes(projectLead)
                    ? "Project default · " + name(projectLead)
                    : "Project default",
                ],
                ...supervisors.map(personOption),
              ]}
              value={chosen}
              onChange={assignSupervisor}
            />
            <small>{process.env.KHP_AUTH ? "Suggested reviewer for this task." : "Saved in this browser for review requests."}</small>
          </Field>
          {(studio || (process.env.KHP_AUTH && (manager || coOwners.length>0))) && a.owner && (
            <Field label="Additional assignees">
              {manager && (
                <TaskPicker
                  people
                  label="Additional assignees"
                  placeholder="Add a project member"
                  options={p.participants.filter((k) =>
                    k !== a.owner && !coOwners.includes(k)).map(personOption)}
                  value=""
                  onChange={(k) => setOthers([...coOwners, k])}
                />
              )}
              <span className="row wrap">
                {coOwners.map((k) => manager ? (
                  <Btn key={k} label={"Remove " + name(k)}
                    onClick={() => setOthers(coOwners.filter((x) => x !== k))}>
                    {name(k)} ×
                  </Btn>
                ) : <span key={k}>{name(k)}</span>)}
                {!manager && !coOwners.length && <small>None</small>}
              </span>
            </Field>
          )}
          <Field label="Start date">{input("start", "date")}</Field>
          <Field label="Due date">
            <input
              type="date"
              value={a.due || ""}
              disabled={!!t?.due && (!manager || !!pendingExtension(t))}
              min={a.start || undefined}
              max={t?.due || undefined}
              onChange={(e) => put({ due: e.target.value })}
            />
          </Field>
          <Field label="Phase">
            <Select
              first={!phase ? "No workflow" : null}
              value={phase}
              options={p.phases}
              onChange={(phase) => put({ phase })}
            />
          </Field>
          <Field label="Priority">
            <Select
              value={a.priority}
              options={["Low", "Normal", "High", "Urgent"]}
              onChange={(priority) => put({ priority })}
            />
          </Field>
        </div>
        <Field label="Blocked by (optional)">{input("blocked")}</Field>
        {t?.due && (
          <small>
            Use the deadline action on the task to request or record an
            extension.
          </small>
        )}
        <Field label="Description">
          <textarea
            value={a.description}
            onChange={(e) => put({ description: e.target.value })}
          />
        </Field>
        <fieldset className="stack" disabled={t?.review === "Submitted"}>
          <Field label="Linked project file">
            <Select
              first="Choose file"
              options={d.files
                .filter((f) => f.project === p.id)
                .map((f) => [f.id, f.name])}
              value={a.file}
              onChange={(k) =>
                put({ file: k, version: pick(d.files, k)?.versions.length })
              }
            />
          </Field>
          {file && (
            <Select
              label="File version"
              options={file.versions.map((v, i) => [
                i + 1,
                "Revision " + (i + 1),
              ])}
              value={a.version}
              onChange={(v) => put({ version: Number(v) })}
            />
          )}
        </fieldset>
        {t?.review === "Submitted" && (
          <small>
            File pinned for review. Decide this delivery before changing the
            file.
          </small>
        )}
        <ReferencePicker
          project={p}
          value={a.references}
          onChange={(references) => put({ references })}
          task
          owner={a.owner}
        />
        <div className="taskEditChecks">
          <h3>Checklist</h3>
          {a.checks.map(([s, on], i) => (
            <div key={i} className="row">
              <label className="row">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    put({
                      checks: a.checks.map((x, j) => (i === j ? (process.env.KHP_AUTH ? [s, !on, ...x.slice(2)] : [s, !on]) : x)),
                    })
                  }
                />
                {s}
              </label>
              <Btn
                className="ghost"
                icon={X}
                label={"Remove " + s}
                onClick={() =>
                  put({ checks: a.checks.filter((_, j) => i !== j) })
                }
              />
            </div>
          ))}
        </div>
        <div className="row">
          <input
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (check.trim()) {
                  put({ checks: [...a.checks, [check.trim(), false]] });
                  type("");
                }
              }
            }}
            placeholder="Add a checklist item"
            value={check}
            onChange={(e) => type(e.target.value)}
          />
          <Btn
            icon={Plus}
            label="Add item"
            disabled={!check.trim()}
            onClick={() => {
              put({ checks: [...a.checks, [check, false]] });
              type("");
            }}
          />
        </div>
        {!lock && (
          <button
            className="btn primary"
            disabled={!phase || !a.title.trim() || busy}
          >
            {busy ? "Saving…" : t ? "Save changes" : "Create task"}
          </button>
        )}
      </fieldset>
    </form>
  );
}
function UploadForm() {
  const { d, modal: m, send, show, busy } = use(),
    [uploads, set] = useState(() =>
      (m.dropped || []).map((file) => ({ file, key: crypto.randomUUID() })),
    ),
    [working, start] = useState(false);
  const save = async () => {
    start(true);
    let rev = d.contentRev;
    for (const item of uploads.filter((f) => !f.ok)) {
      const data = await send(
        {
          op: "upload",
          destination: m.destination,
          project: m.project,
          name: item.file.name,
          file: m.file,
          rev,
        },
        null,
        item.file,
        item.key,
      );
      item.ok = !!data;
      if (data) rev = data.contentRev;
      item.tried = true;
      set([...uploads]);
    }
    start(false);
  };
  return (
    <div className="stack">
      <p>
        <ProjectLocation project={m.project} />{" "}
        {m.file ? " · New revision of " + pick(d.files, m.file).name : ""}
      </p>
      <input
        type="file"
        multiple={!m.file}
        disabled={busy || working}
        onChange={(e) =>
          set(
            Array.from(e.target.files, (file) => ({
              file,
              key: crypto.randomUUID(),
            })),
          )
        }
      />
      {uploads.map((f) => (
        <span key={f.key}>
          {f.file.name} ·{" "}
          {f.ok ? "Uploaded" : f.tried ? "Failed" : size(f.file.size)}
        </span>
      ))}
      {uploads.length > 0 && uploads.every((f) => f.ok) ? (
        <Btn onClick={() => show(null)}>Done</Btn>
      ) : (
        <Btn
          className="primary"
          disabled={!uploads.length || working}
          onClick={save}
        >
          {working
            ? "Uploading…"
            : uploads.some((f) => f.tried)
              ? "Retry failed files"
              : "Upload"}
        </Btn>
      )}
    </div>
  );
}
function Preview() {
  const { modal: m, d, open, send, say, show, remote } = use(),
    f = m.file ? pick(d.files, m.file) : pick(d.library, m.asset);
  const [v, version] = useState(m.v || f?.versions?.length || 1),
    [dest, select] = useState(m.project || ""),
    [rend, width] = useState(""),
    [zoom, enlarge] = useState(false);
  if (!f) return <Missing />;
  const marked = pictureTasks(d, { kind: "File", id: f.id, version: v });
  const url = fileUrl(f, v) + (!process.env.KHP_AUTH && rend ? "&width=" + rend : ""),
    meta = f.versions?.[v - 1],
    path = m.file ? pathOf(d, f.project) : process.env.KHP_AUTH ? f.folder + " / " + f.name : "/assets/" + f.folder + "/" + f.name;
  return (
    <div className="stack">
      <div>
        <h2>{f.name}</h2>
        <p>{m.file ? <ProjectLocation project={f.project} /> : path}</p>
        {f.asset && (
          <small>From Library · {pick(d.library, f.asset)?.folder}</small>
        )}
      </div>
      <div className="viewer">
        {process.env.KHP_AUTH && m.asset && f.record?.kind !== "file" ? (
          <div className="stack">
            <p>{f.detail}</p>
            {f.record?.kind === "url" && <a href={f.url} target="_blank" rel="noopener noreferrer">{f.url}</a>}
          </div>
        ) : imgFile(f) ? (
          <button onClick={() => enlarge(!zoom)}>
            <img className={zoom ? "zoom" : ""} alt={f.name} src={url} />
          </button>
        ) : /\.pdf$/i.test(f.name) ? (
          <iframe className="pdfView" title={f.name} src={url} />
        ) : /\.(mp4|webm|mov)$/i.test(f.name) ? (
          <video
            controls
            src={url}
            poster={
              !process.env.KHP_AUTH && (meta?.src === "spin.mp4" || f.src === "spin.mp4")
                ? "/cover.jpg"
                : undefined
            }
          />
        ) : /\.(mp3|ogg|wav)$/i.test(f.name) ? (
          <audio controls src={url} />
        ) : (
          <>
            <Thumb f={f} />
            <p>Download the source file to open it locally.</p>
          </>
        )}
      </div>
      {meta ? (
        <>
          {process.env.KHP_AUTH ? <remote.FilePlaces key={meta.id} file={f} version={meta} /> : filePlaces(d, f, v).map((r) => (
            <SourceButton r={r} key={JSON.stringify(r)} />
          ))}
          <small>
            {size(meta.size)} · <MemberLink u={meta.owner} /> · {dates(meta.at)} at{" "}
            {time(meta.at)}
          </small>
          <Select
            value={v}
            label="Revision"
            options={f.versions.map((x, i) => [
              i + 1,
              "v" + (i + 1) + " · " + name(x.owner) + " · " + since(x.at),
            ])}
            onChange={(x) => version(Number(x))}
          />
        </>
      ) : (
        <>
          <small>{process.env.KHP_AUTH ? f.type : <>Original · {size(f.size)} · Available</>}</small>
          {!process.env.KHP_AUTH && imgFile(f) && (
            <Select
              first="Original"
              value={rend}
              options={[
                [360, "Low · 360 px"],
                [720, "Mid · 720 px"],
              ]}
              onChange={width}
            />
          )}
        </>
      )}
      <div className="row wrap">
        {meta && (
          <PictureButton
            file={f}
            version={v}
            returnTo={{ type: "File details", file: f.id, v }}
          />
        )}
        {!!url && <a className="btn primary" href={process.env.KHP_AUTH ? url : url + "&download=1"} download
          onClick={(event) => {
            if (meta && !d.browserDemo) void downloadSmallFile(event, f.name, meta.size, say);
          }}>
          <Download size={16} />
          Download
        </a>}
        {meta ? (
          <Btn
            icon={Upload}
            onClick={() => open("Upload", { file: f.id, project: f.project })}
          >
            Upload revision
          </Btn>
        ) : (
          <Btn
            icon={Copy}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(path);
                say("Path copied");
              } catch {
                say("Select and copy the path above");
              }
            }}
          >
            Copy path
          </Btn>
        )}
      </div>
      {meta ? (
        <>
          <div className="between">
            <h3>Linked tasks</h3>
            <Btn
              icon={Plus}
              onClick={() =>
                open("New task", { project: f.project, file: f.id, v })
              }
            >
              New task
            </Btn>
          </div>
          <TaskList
            items={d.tasks.filter(
              (t) =>
                marked.includes(t.id) ||
                (t.file === f.id && t.version === v) ||
                (d.taskReferences[t.id] || []).some(
                  (l) =>
                    (l.kind === "File" ? l.id : l.file) === f.id &&
                    l.version === v,
                ) ||
                deliveries(t).some((r) => r.file === f.id && r.version === v) ||
                d.posts.some(
                  (m) =>
                    m.taskId === t.id &&
                    messageLinks(m).some(
                      (l) =>
                        l.kind === "File" && l.id === f.id && l.version === v,
                    ),
                ),
            )}
            showPath={false}
          />
          {d.posts
            .filter((x) =>
              messageLinks(x).some(
                (l) => l.kind === "File" && l.id === f.id && l.version === v,
              ),
            )
            .map((x) => (
              <button
                key={x.id}
                className="link"
                onClick={() =>
                  x.taskId
                    ? open("Task details", { task: x.taskId, anchor: x.id })
                    : open("Replies", { post: x.parent || x.id })
                }
              >
                {messageTitle(x)}
              </button>
            ))}
        </>
      ) : (
        <>
          <Field label="Link a reference to">
            <Select
              first="Choose a project"
              value={dest}
              onChange={select}
              options={d.projects
                .filter((p) => canLinkAsset(d, p.id, f.id))
                .map((p) => [p.id, p.path])}
            />
          </Field>
          <Btn
            icon={Link2}
            disabled={!dest || (process.env.KHP_AUTH && d.refs.some(r => r.asset === f.id && r.project === dest))}
            onClick={async () => {
              if (
                await send(
                  { op: "useAsset", project: dest, asset: f.id },
                  "Linked to " + pathOf(d, dest),
                )
              )
                show(null);
            }}
          >
            Link to project
          </Btn>
        </>
      )}
    </div>
  );
}
if (!process.env.KHP_AUTH && !mountLocalEditor())
  createRoot(document.querySelector("#root")).render(
    <PortalEntry>
      <App />
    </PortalEntry>,
  );
