// The protected bundle mounts the same application as Preview Windows.
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ListChecks, MessageSquare, Pencil, Clapperboard } from "lucide-react";
import { createRoot } from "react-dom/client";
import { App } from "../main";
import { SourceButton } from "../creative-pages";
import { placementRoute } from "./production-rows.mjs";
import { studioRoute } from "../studio/routes.mjs";
import { schedules, hoursFor, proposedWeek } from "./schedules.mjs";
import { ToolAccess } from "./tool-access";
import { ProjectSetup } from "../space-shared";
import { ProjectAccess } from "../project-access";
import { ctx, use, Btn, clearDirectory } from "../shared";
import { clearComposers } from "../conversation";
import { Assistant } from "../assistant";
import { Session } from "../account";
import { PortalEntry, usePortalSession, AccountSecurity, CreateProject,
  NewAccount, AccountRecovery, ConfirmChange, GenerateSeries } from "../khp3";
import { accessProblem } from "../session-ui";
import { allPages, portalClient } from "./client.mjs";
import { DirectoryTrash, GroupName } from "./directory-actions";
import { ProjectRecords } from "./project-records";
import { ServiceDetails } from "./status";
import { ReaderSetup, ShiftCorrection } from "./attendance-review";
import { readerChange } from "./reader-data.mjs";
import { monthAttendance, readRoute, projectSettings, chatUpdate, withLinks, signals, taskUpdate, attendanceMonitor } from "./views.mjs";
import { availableReviewers, projectPlans } from "./task-plans.mjs";
import { commit, problem } from "./commands.mjs";
import {readImportLinks,importRow} from "./cutroom-tasks.mjs";
import {backup,reviewTransfer,restoreTransfer} from "./workspace-data.mjs";
import {CaptureRecovery,ShareDraft} from "./capture";
import {WorkspaceChat} from "./workspace-chat";
import { Export } from "./cashbook";
import { CalendarManager } from "./calendar";
import { Claim, Expenses, loadExpenses } from "./expenses";
import { SheetEditor } from "./sheets";
import { StoryEditor } from "./stories";
import { MoodEditor } from "./mood";
import { CutEditor } from "./cuts";
import "../studio/host.css";
import "../studio/source/modules/writer/app/documents.css";
import "./integration.css";

const client = portalClient();

function NewProject() {
  const { modal, go } = use();
  return <CreateProject initialParent={modal.project || ""} onCreated={id => go("Projects", id)} />;
}

function AttendanceReview({ review, back, complete }) {
  return <ConfirmChange review={review} back={back} action="Confirm attendance change"
    confirm={(body,options)=>client.confirmAttendanceChange(review.review_id,body,options)}
    complete={complete} />;
}

function CaseReview({ review, back }) {
  const { go } = use();
  return <ConfirmChange review={review} back={back} action="Submit request"
    confirm={(body, options) => client.submitCase(review.review_id, body, options)}
    complete={receipt => go("Reports", receipt.case_id)} />;
}

function FilePlaces({file,version}) {
  const [refs,setRefs]=useState([]);
  const [error,fail]=useState("");
  useEffect(()=>{
    const request=new AbortController();
    const {signal}=request;
    allPages((query,options)=>client.listFilePlacements(file.id,version.id,query,options),{},signal)
      .then(rows=>{if(!signal.aborted) setRefs(rows);})
      .catch(e=>{if(!signal.aborted) fail(problem(e));});
    return ()=>request.abort();
  },[file.id,version.id]);
  if(error) return <p role="alert">{error}</p>;
  return refs.map(row=>{
    const panel=row.kind==="panel";
    const detail=row.label || (panel?"Panel ":"Shot ")+(row.position+1);
    const placement={kind:"SceneFlow",id:row.document_id,sourceLabel:row.title+" · "+detail,
      sourceRoute:placementRoute(row.project_id,row.document_id,panel?"story":"cut",row)};
    return <SourceButton key={row.document_id+"/"+row.source_id} r={placement} />;
  });
}

function ProjectSettings() {
  const current = use();
  const {d, modal} = current;
  const id = modal.project || modal.space.slice(2);
  const selected = d.projects.find(p => p.id === id);
  const [detail, set] = useState(selected?.record);
  const [error, fail] = useState("");
  useEffect(() => {
    if (detail?.id === id) return;
    const request = new AbortController();
    const {signal} = request;
    client.getProject(id,{signal}).then(row => { if (!signal.aborted) set(row); })
      .catch(e => { if (!signal.aborted) fail(problem(e)); });
    return () => request.abort();
  },[id,detail]);
  if (error) return <p role="alert">{error}</p>;
  if (detail?.id !== id) return <p role="status">Loading project…</p>;
  const key = "p:" + id;
  const space = d.spaces[key];
  const settings = {...space.settings,...projectSettings(detail)};
  return <ctx.Provider value={{...current, d:{...d,
    projects:d.projects.map(p => p.id === id ? {...p,name:detail.name,record:detail} : p),
    spaces:{...d.spaces,[key]:{...space,settings}},
  }}}><ProjectSetup /></ctx.Provider>;
}

function ProjectReview({ proposal, back }) {
  const {go, show, refresh, say, pid} = use();
  const [review, set] = useState();
  const [error, fail] = useState("");
  useEffect(() => {
    const request = new AbortController();
    const {signal} = request;
    client.previewProject(proposal, {signal}).then(plan => { if (!signal.aborted) set(plan); })
      .catch(e => { if (!signal.aborted) fail(problem(e)); });
    return () => request.abort();
  },[proposal]);
  if (error) return <><p role="alert">{error}</p><Btn onClick={back}>Back</Btn></>;
  if (!review) return <p role="status">Checking changes…</p>;
  return <ConfirmChange review={review} back={back}
    confirm={(body,options) => client.confirmProject(review.review_id,body,options)}
    complete={() => {
      show(null);
      say("Changes saved");
      if (proposal.kind === "restore") go("Projects",proposal.project_id);
      else if (pid && ["archive","unarchive","recycle"].includes(proposal.kind)) go("Projects");
      else refresh();
    }} />;
}

function Members() {
  const current = use();
  const { modal, remote, d } = current;
  const [access, setAccess] = useState(null);
  const [error, fail] = useState("");
  const project = modal.project;
  useEffect(() => {
    if (!d.viewer.admin) return;
    const request = new AbortController();
    const { signal } = request;
    remote.read("#/Admin/Access/project:" + project, signal).then(data => {
      if (signal.aborted) return;
      if (!data.effective) return fail("Project unavailable.");
      setAccess(data);
    }).catch(e => { if (!signal.aborted) fail(problem(e)); });
    return () => request.abort();
  }, [remote, project, d.viewer.admin]);
  if (!d.viewer.admin) return <ProjectAccess />;
  if (error) return <p role="alert">{error}</p>;
  if (access?.parts[2] !== "project:" + project) return <p role="status">Loading access…</p>;
  return <ctx.Provider value={{ ...current, d: access }}><ProjectAccess /></ctx.Provider>;
}

function TaskUndo() {
  const { modal:{review}, show, refresh, say } = use();
  return <ConfirmChange review={review} back={() => show(null)} action="Confirm undo"
    confirm={(body, options) => client.confirmUndo(review.review_id, body, options)}
    complete={() => {
      show(null);
      refresh();
      say("Previous task details restored");
    }} />;
}

function AccessReview() {
  const { modal, show, refresh, say, go } = use();
  const review = modal.plan.accessReview;
  return <ConfirmChange review={review} back={() => show(modal.returnDialog || null)}
    confirm={(body, options) => client.confirmAccess(review.review_id, body, options)}
    complete={() => {
      show(null);
      say("Changes saved");
      const section = {team:"Departments",role:"Roles",user:"Users",status:"Users"}[modal.action?.kind];
      if (section) go("Admin",section);
      else refresh();
    }} />;
}

function AddAccount() {
  const { d, go } = use();
  return <NewAccount organization={d.organization} done={() => go("Admin", "Users")} />;
}

function Recovery({ id }) {
  const {refresh}=use();
  const [account,set]=useState(null),[error,warn]=useState("");
  const [revision,reload]=useState(0);
  function closeRecovery(){
    // Dismiss the one-time credential even if refreshing the account fails.
    set(null);
    reload(value=>value+1);
    refresh();
  }
  useEffect(()=>{
    const ctl=new AbortController();
    warn("");
    client.getAccount(id,{signal:ctl.signal}).then(data=>{
      if(!ctl.signal.aborted)set(data);
    }).catch(e=>{if(!ctl.signal.aborted)warn(accessProblem(e));});
    return ()=>ctl.abort();
  },[id,revision]);
  if(error)return <p role="alert">{error}</p>;
  return account?.id===id ? <AccountRecovery key={id} account={account} done={closeRecovery} /> :
    <small role="status">Loading recovery options…</small>;
}

function ProjectExpenses() {
  const { d, modal } = use();
  const [claim,select]=useState(null);
  const [revision, refresh] = useState(0);
  const [data, show] = useState();
  const [error, warn] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    warn("");
    show(null);
    const load=claim ? client.getClaim(claim,{signal:controller.signal}) : loadExpenses(client, modal.project, controller.signal);
    load.then(result=>{if(!controller.signal.aborted)show({claim,result});})
      .catch(e => { if (!controller.signal.aborted) warn(accessProblem(e)); });
    return () => controller.abort();
  }, [modal.project, claim, revision]);
  const reload=()=>refresh(v=>v+1);
  if (error) return <div role="alert">{error} <button onClick={reload}>Retry</button>
    {claim && <button onClick={()=>select(null)}>Back to project expenses</button>}</div>;
  if(!data || data.claim!==claim)return <p role="status">Loading…</p>;
  if(claim)return <Claim claim={data.result} refresh={reload} back={()=>select(null)}/>;
  return <Expenses {...data.result} viewer={d.viewer} day={d.day} refresh={reload} onClaim={select}/>;
}

function MemorySettings() {
  const { assistant } = use();
  return <section className="panel box"><div className="between"><h2>AI memory</h2>
    <Btn onClick={() => assistant.current?.show({ memory: "personal" })}>Manage memory</Btn></div>
    <p className="aiHint">Review, edit or forget personal preferences in KHP Chatbot.</p></section>;
}

function StudioBar({ doc, status, files, retry }) {
  const { d, go, open, closeBoard } = use();
  const project = doc.project_id, flow = doc.kind === "story" || doc.kind === "cut";
  const collection = flow ? "SceneFlow" : doc.kind === "mood" ? "Canvas" : "Cutroom";
  const candidates = project ? d.boards.filter(b => b.project === project) : Object.values(d.catalog.files);
  const story = doc.kind==="story"?doc:candidates.find(b=>b.record?.kind==="story" &&
    b.record.group_id===doc.group_id)?.record;
  return <div className="qbTop">
    <button className="portalHome" title="Back to project"
      onClick={() => project ? go("Projects", project) : go(collection)}>KHP PORTAL</button>
    <span className={"qbIcon " + (flow ? "flow" : "writer")}>
      {flow ? <Clapperboard size={18} /> : <Pencil size={18} />}
    </span>
    <strong>{doc.kind === "mood" ? "Mood board" : collection}</strong>
    <select aria-label="Switch creative tool" value="" onChange={e => {
      const mode=e.target.value;
      if (story && project && (mode==="animatic" || mode==="storyboard"))
        return go(...studioRoute({project,flow:story.id,mode,...(doc.kind==="cut"?{source:doc.id}:{})}));
      const file = candidates.find(b => b.id === mode);
      if (file) project ? go(file.type, project, file.id) : go("Module", file.id);
    }}>
      <option value="">Switch tool</option>
      {candidates.filter(b => b.id !== doc.id).map(b => <option key={b.id} value={b.id}>
        {b.tool || b.type} · {b.name}
      </option>)}
      {project && story && <><option value="storyboard">Storyboard</option><option value="animatic">Animatic</option></>}
    </select>
    <span>{doc.title}</span>
    <small id="qbSave" role="status">{status}</small>
    {retry && <button type="button" className="tab" onClick={retry}>Retry sync</button>}
    {flow && doc.can_edit && <button className="tab dsBell" aria-label="Notifications" title="Notifications"
      onClick={()=>open("Notifications")}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M3 15h14l-2-4V8a5 5 0 0 0-10 0v3ZM8 17q2 3 4 0M10 1v2" />
      </svg>
    </button>}
    <Btn className="tab" icon={ListChecks} onClick={() => project ? go("Projects",project,"Tasks") : go("My tasks")}>Tasks</Btn>
    <Btn className="tab" icon={CalendarDays} onClick={() => go("Calendar")}>Calendar</Btn>
    <Btn className="tab" icon={MessageSquare} onClick={() => project ? go("Messages", project) : go("Messages")}>Messages</Btn>
    {files && <button type="button" className="tab" aria-label="File" title="File" onClick={files}>{flow ? "File" : "•••"}</button>}
    <button className="tab portalClose" aria-label="Close editor" onClick={() => {
      const leave = () => closeBoard(collection);
      if (client.canNavigate(leave)) leave();
    }}>×</button>
  </div>;
}

function Editor({ id }) {
  const { remote, go, page, pid } = use();
  const [revision, reload] = useState(0);
  const [state, display] = useState();
  const [error, fail] = useState("");
  const allowOffline = remote.allowOffline;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    display(null);
    fail("");
    if (id === "studio") return;
    client.getDocument(id, { signal }).then(async doc => {
      const checkpoint = await client.getCheckpoint(doc.id, doc.checkpoint_id, { signal });
      if (!signal.aborted) display({ doc, checkpoint });
    }).catch(e => { if (!signal.aborted) fail(accessProblem(e)); });
    return () => controller.abort();
  }, [id, revision]);
  const Content = state && { script:SheetEditor,word:SheetEditor,slides:SheetEditor,sheet: SheetEditor, story: StoryEditor, cut: CutEditor, mood: MoodEditor }[state.doc.kind];
  if (id === "studio") return <div className="loading">
    <Btn onClick={() => go(page === "Storyboard" ? "SceneFlow" : page, "p:" + pid)}>Open project files</Btn>
  </div>;
  return <section className="qbModule portalDocument">
    {!Content && <Btn onClick={() => go("Resources")}>Back</Btn>}
    {error && <p role="alert">{error}</p>}
    {Content && <Content {...state} Header={StudioBar} refresh={() => reload(v => v + 1)}
      screenKey={location.hash} allowOffline={allowOffline} />}
  </section>;
}

function useDesk(say, d, send, busy) {
  const [last, store] = useState(null);
  const remember = item => store(item && {...item,route:d.route,user:d.user,policy:d.orgVersion});
  useEffect(()=>{store(null);},[d?.route,d?.user,d?.orgVersion]);
  // Only the exact acknowledged revision can be reversed. The send function
  // must belong to this render so an undo uses the current server version.
  function localAction(forward) {
    if (!d || !last || d.route!==last.route || d.user!==last.user ||
        d.orgVersion!==last.policy || !!last.reversed!==forward) return null;
    const command=forward ? last.after : last.before;
    if (!command) return null;
    if(command.op==="restorePrivateDraft")return {label:last.label,revert:async()=>{
      if(await send(command,"Private draft restored",null,last.request))remember(null);
    }};
    const revision=data=>command.op==="prefs" ? data.preferences.version :
      data.tasks.find(t=>t.id===command.task)?.record.version;
    if (revision(d)!==last.version) return null;
    return {label:last.label, revert:async()=>{
      const result=await send(command, (forward?"Redid ":"Undid ")+last.label);
      if (result) remember({...last,reversed:!forward,version:revision(result)});
    }};
  }
  const batch = changes => send({ op: "desk", changes });
  async function put(kind,key,value) {
    const draft=kind==="drafts" && value===null && d.workspace.drafts[key];
    const saved=await batch([[kind,key,value]]);
    // Discard clears text on the server. A private undo creates a fresh
    // private draft with one receipt, scoped to this view and login.
    if(saved && draft)remember(draft.author===d.user && !draft.shared ?
      {label:"discard draft",before:{op:"restorePrivateDraft",project:draft.project,draft},
        request:crypto.randomUUID()} : null);
    return saved;
  }
  const history = d?.workspace.boardHistory;
  const action = key => history?.[key] ? {
    label:history[key], revert:()=>put("boardHistory",history.id,key),
  } : null;
  const undo = history ? action("undo") : localAction(false);
  const redo = history ? action("redo") : localAction(true);
  useEffect(()=>{
    if ((!undo && !redo) || busy) return;
    const keys = event => {
      if (event.defaultPrevented || event.repeat || event.altKey || !(event.ctrlKey || event.metaKey) ||
          event.key.toLowerCase() !== "z" || event.target.closest?.("input,textarea,select,[contenteditable]") ||
          document.querySelector("dialog[open],.khEditor,main[aria-busy=true]")) return;
      const item = event.shiftKey ? redo : undo;
      if (item) { event.preventDefault(); item.revert(); }
    };
    document.addEventListener("keydown",keys);
    return ()=>document.removeEventListener("keydown",keys);
  },[history,undo,redo,busy]);
  return {
    pending:busy, savePlan:(task,form)=>send({op:"savePlan",task,...form}),
    reviewers:(task,signal)=>availableReviewers(client,task,signal),
    askReview:proposal=>send({op:"askReview",task:proposal.task,proposal}),
    decide:(task,ticket,approve,note)=>send({op:"decideTicket",task,ticket,approve,note}),
    ready: !!d, local: { ...d?.workspace, ...d?.postOptions }, undo, remember, put, batch,
    save: (settings, label) => {
      if (settings && typeof settings==="object" && ("columns" in settings || "filters" in settings)) {
        const {filters,columns}=settings;
        const value=columns ? {sheetColumns:columns} : {sheetFilters:filters?
          {...filters,project:filters.project||null,person:filters.person||null}:null};
        const key=Object.keys(value)[0];
        const previous=d.preferences.settings[key]??null;
        return send({op:"prefs",value}, label==="sheet filters"?"Saved filters and sort":undefined).then(result=>{
          if(result && JSON.stringify(result.preferences.settings[key]??null)!==JSON.stringify(previous))
            remember({label,version:result.preferences.version,
              before:{op:"prefs",value:{[key]:previous}},after:{op:"prefs",value}});
          return result;
        });
      }
      return put(settings,"",label);
    }, redo,
    consumeDraft: () => say("This draft could not be consumed."),
  };
}

function modules(d, send) {
  return {
    db: d?.catalog, read: async () => d?.catalog,
    async save(change) {
      let message;
      const result = await send({ op: "module", change }, undefined, undefined, undefined, reason => { message = reason; });
      if (!result) throw Error(message || "Could not save the creative file.");
      return result;
    },
  };
}

function Workspace({ bootstrap }) {
  const { signOut, session } = usePortalSession();
  const logout = useRef(signOut);
  logout.current = signOut;
  const [online, connection] = useState(null);
  const [offlineEditor, allowOffline] = useState(null);
  const [suspended, suspend] = useState(false);
  useEffect(() => {
    if (online !== false) { suspend(false); return; }
    const check = () => { if (document.hidden) suspend(true); };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [online]);
  const remote = useMemo(() => ({
    read: (route, signal, last) => readRoute(client, bootstrap, route, signal, history.state?.view?.subprojects, last),
    resolveProject:(id,signal)=>client.resolveLink({kind:"project",id},{signal}),
    async search(text, signal) {
      const [items, members] = await Promise.all([
        client.searchPortal({ text, limit: 25 }, {signal}),
        client.listMembers({ search:text, limit: 12 }, {signal}),
      ]);
      return [
        ...items.rows.map(item => ({ kind: item.kind === "project" ? "Project" : "Task",
          name:item.label, detail:item.breadcrumb, fromSearch:true, route:[item.kind === "project" ? "Projects" : "Tasks",item.id] })),
        ...members.rows.map(person => ({ kind:"Member",name:person.display_name,detail:person.title,
          route:["Members",person.id] })),
      ];
    },
    FilePlaces, Members, ProjectReview, ProjectSettings, GenerateSeries, ToolAccess, ProjectRecords, DirectoryTrash, GroupName,
    documentLocations:(id,signal)=>client.getDocument(id,{signal}),
    async sheetAudience(id,signal) {
      const doc = await client.getDocument(id,{signal});
      if (!doc.can_share) throw Object.assign(new Error("Only the owner can share this file."),{display:true});
      const rows = await allPages(client.listMembers,{},signal);
      return {doc,choices:rows.filter(p => p.id !== doc.owner_id).map(p => [p.id,p.display_name])};
    },
    backup: (...args)=>backup(client,...args),
    reviewTransfer: (...args)=>reviewTransfer(client,...args),
    restoreTransfer: (...args)=>restoreTransfer(client,...args),
    readImportLinks: (...args)=>readImportLinks(client,...args),
    importRow: (...args)=>importRow(client,...args),
    boardEdits: signal=>allPages(client.listBoards,{include_removed:true},signal),
    reverseBoard: (id,version,action,signal)=>client.editBoard(id,
      {base_version:version,change:{action}}, {signal,requestId:crypto.randomUUID()}),
    schedules:(...args)=>schedules(client,...args),
    availableEvidence:async signal=>(await allPages(client.listTransfers,{},signal))
      .filter(item=>item.purpose==="evidence" && !item.attached && item.state==="published" && item.version_id),
    assignedPlan:(id,signal)=>client.getPlan(id,{signal}),
    hoursFor:(...args)=>hoursFor(client,...args),
    proposedWeek,
    workflow: (id, signal) => client.getWorkflow(id, {signal}),
    projectPlans,
    taskUpdate: (data, task, signal) => taskUpdate(client, data, task, signal),
    task: (id, signal) => client.getTask(id,{signal}),
    attendanceMonitor: (...args) => attendanceMonitor(client,...args),
    monthAttendance: (...args) => monthAttendance(client,...args),
    previewReader: args=>client.previewAttendanceChange(readerChange(args)),
    AttendanceReview, ReaderSetup, ShiftCorrection, ServiceDetails,
    async conversationFiles(id,signal) {
      const channel=await client.getConversation(id,{signal});
      return allPages((query,o)=>client.listConversationFiles(channel.id,query,o),{}, signal);
    },
    readerRuns:(id,period,cursor)=>client.listReaderRuns(id,{...period,cursor}),
    chat: (data, signal) => chatUpdate(client, data, signal), withLinks,
    command: (data, action, options) => commit(client, data, action, options),
    listen: client.subscribeChat, canNavigate: hash => client.canNavigate(() => { location.hash = hash; }),
    signOut: () => logout.current(), signals, problem, allowOffline, useDesk, modules, NewProject, Editor,
    Security: AccountSecurity, AccessReview, TaskUndo, CaseReview, NewAccount: AddAccount, Recovery, Assistant, MemorySettings, WorkspaceChat,
    Expenses: ProjectExpenses, Export, CaptureRecovery, ShareDraft, CalendarManager,
  }), [bootstrap]);
  useEffect(() => {
    const stop = client.watch(bootstrap, connection);
    return () => { stop(); clearComposers(); clearDirectory(); history.replaceState(null, "", location.href); };
  }, [bootstrap]);
  const accessible = online !== false || (!suspended && offlineEditor === location.hash &&
    Date.parse(session.expires_at) > Date.now());
  return <Session.Provider value={{ info: { protected: true, deployed: true }, change: signOut }}>
    {!accessible && <div className="loading" role="status">Reconnecting to KHP Portal…</div>}
    <div style={{display: accessible ? "contents" : "none"}}><App remote={remote} /></div>
  </Session.Provider>;
}

createRoot(document.getElementById("root")).render(<PortalEntry client={client} workspace={Workspace} />);
