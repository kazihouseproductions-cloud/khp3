import {useEffect,useState} from "react";
import {Btn,Field,use} from "../shared";
import {usePortalSession,accessProblem} from "../session-ui";
import {allPages} from "./client.mjs";
import {useCommand} from "./tasks";

export function GroupName({id}){
  const {client}=usePortalSession();
  const {refresh,show,say}=use();
  const [group,set]=useState(null),[error,warn]=useState("");
  const {submit,notice,blocked}=useCommand(()=>{
    show(null);
    refresh();
    say("Group renamed");
  });
  useEffect(()=>{
    const ctl=new AbortController();
    client.getGroup(id,{},{signal:ctl.signal}).then(data=>{
      if(!ctl.signal.aborted)set(data);
    }).catch(e=>{if(!ctl.signal.aborted)warn(accessProblem(e));});
    return ()=>ctl.abort();
  },[id,client]);
  if(error)return <small role="alert">{error}</small>;
  if(!group?.can_edit)return null;
  return <details>
    <summary>Rename group</summary>
    <form className="stack section" onSubmit={e=>{
      e.preventDefault();
      const title=String(new FormData(e.currentTarget).get("title")).trim();
      if(title && title!==group.title)submit(o=>client.editGroup(group.id,{base_version:group.version,title},o));
    }}>
      <Field label="Group name"><input required name="title" maxLength={120} defaultValue={group.title}/></Field>
      {notice}
      <Btn type="submit" disabled={blocked}>Save group name</Btn>
    </form>
  </details>;
}

export function DirectoryTrash({id,entries}){
  const {client}=usePortalSession();
  const {refresh,say}=use();
  const [open,expand]=useState(false),[items,set]=useState(null),[error,warn]=useState("");
  const {submit,notice,blocked}=useCommand(()=>{
    say("Directory item restored");
    refresh();
  });
  useEffect(()=>{
    if(!open)return;
    set(null);
    warn("");
    const ctl=new AbortController();
    allPages((q,o)=>client.listRecycled(id,q,o),{},ctl.signal).then(rows=>{
      if(!ctl.signal.aborted)set(rows);
    }).catch(e=>{if(!ctl.signal.aborted)warn(accessProblem(e));});
    return ()=>ctl.abort();
  },[id,client,open,entries]);
  const folders=entries.filter(r=>r.kind==="Folder" && r.perm.edit);
  return <details onToggle={e=>expand(e.currentTarget.open)}>
    <summary>Directory trash</summary>
    <div className="stack section">
      {notice}
      {error && <p role="alert">{error}</p>}
      {open && !items && !error && <small>Loading…</small>}
      {items?.length===0 && <small>No deleted items.</small>}
      {items?.map(item=><form key={item.id} className="row wrap" onSubmit={e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        const name=String(f.get("name")).trim();
        if(name)submit(o=>client.restoreItem(id,item.id,{base_version:item.version,name,parent_id:f.get("parent") || null},o));
      }}>
        <Field label={item.kind+" · "+item.name}><input required name="name" maxLength={120} defaultValue={item.name}/></Field>
        <Field label="Restore to"><select name="parent" defaultValue={folders.some(r=>r.id===item.parent_id)?item.parent_id:""}>
          <option value="">Directory</option>
          {folders.map(row=><option key={row.id} value={row.id}>{[...(row.record?.path||[]).map(p=>p.name),row.name].join(" / ")}</option>)}
        </select></Field>
        <Btn type="submit" disabled={blocked}>Restore item</Btn>
      </form>)}
    </div>
  </details>;
}
