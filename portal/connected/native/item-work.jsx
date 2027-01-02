import { pictureTasks } from "./picture-work.mjs";
import { usePortalSession, accessProblem } from "../../session-ui";
import { Btn } from "../../form-controls";
import { useCommand } from "../tasks";

// Make the original Inspector forms pin the acknowledged scene, even when
// the author edits the heading and opens the form in the same keystroke.
export function sceneTasks({q,client,doc,project,d,signal,finish,links,present}){
  const mood=doc.kind==="mood";
  const prefix=mood?"boardCard/":"scene/";
  const choices=doc.can_schedule ? project?.participants||[] : [d.user];
  async function prepare(key,picture=false){
    if(!project)throw Error("Open a project file to connect tasks.");
    if(q.view || !doc.can_edit)throw Error("Edit access is required to connect tasks.");
    const item=!mood&&!key?.startsWith(prefix)&&q.productionItem?.(key);
    if(!key?.startsWith(prefix)&&!item&&!picture)throw Error("Select an item to link.");
    if(item&&!picture)q.pinItem(key);
    if(!await finish())throw Error("Save pending edits first.");
    signal.throwIfAborted();
    const id=q.workSource(key);
    const current=await client.getDocument(doc.id,{signal});
    const {sequence,generation}=current;
    if(!current.can_edit || generation!==doc.generation || sequence!==q.snapshot().sequence)
      throw Error("The file changed. Reopen before linking.");
    const head=await client.getCheckpoint(doc.id,current.checkpoint_id,{signal});
    const revision_id=head.sequence===sequence?head.id:
      (await client.saveRevision(doc.id,{generation,sequence},{signal})).id;
    const source=await client.getSource(doc.id,id,{revision_id},{signal});
    if(source.kind!==(mood?"card":picture||item&&item.category!=="Scene"?"asset":"scene"))throw Error("Choose an available source.");
    await links.reloadWork();
    signal.throwIfAborted();
    if(!q.workReady())throw Error("Reopen this file to check the current links.");
    return {doc:current,source,pin:{document_id:doc.id,base_version:current.version,revision_id,source_id:id}};
  }
  async function review(key,command,picture=false){
    try{
      const {doc:current,source,pin}=await prepare(key,picture);
      const proposal=await command(pin);
      signal.throwIfAborted();
      return await new Promise(resolve=>{
        const cancel=()=>resolve(null);
        signal.addEventListener("abort",cancel,{once:true});
        present({doc:current,source,proposal,settle(value){
          signal.removeEventListener("abort",cancel);
          resolve(value);
        }});
      });
    }catch(error){
      if(error.name==="AbortError")return null;
      throw error.status?Error(accessProblem(error)):error;
    }
  }
  return {
    ...pictureTasks({q,doc,project,d,client,signal,links,review,accessProblem}),
    sceneAccess:!!project && !q.view && !!doc.can_edit,
    sceneOwners:choices.filter(id=>d.people[id]).map(id=>({id,name:d.people[id].name})),
    sceneSchedule:!!doc.can_schedule,
    taskPanel(key){q.jumpItem(key,"Tasks");},
    dates(start,due,commit,field){present({dates:{start,due,commit,field}});},
    async batch62(rows){
      if(!rows.length||q.view)return;
      try{
        if(!project||rows.length>100)throw Error("Choose up to 100 items in a project.");
        for(const row of rows)q.pinItem(row.key);
        await review(rows[0].key,async base=>{
          const {policy_version}=await client.getTools(project.id,{},{signal});
          const items=rows.map(row=>{
            const owners=row.who?q.sceneOwners.filter(p=>p.name===row.who):[];
            if(row.who&&owners.length!==1)throw Error("Check the assignment for "+row.name+".");
            if(!doc.can_schedule&&row.due)throw Error("Scheduling access is required to set a deadline.");
            return {...base,source_id:q.workSource(row.key),department:row.dept||null,
              change:{intent:"create",title:row.name,relation:"primary",
                owner_id:owners[0]?.id||(doc.can_schedule?null:d.user),due_date:row.due||null}};
          });
          return {batch:true,plan:await client.previewProductionWork({base_version:policy_version,items},{signal})};
        });
      }catch(error){if(!signal.aborted)present({error:error.message});}
    },
    async addRelated(key){
      try{present(await prepare(key));}
      catch(error){if(!signal.aborted)present({error:error.status?accessProblem(error):error.message});}
    },
    make59(rows,who,group,due,hours,receipt,parent){
      if(Array.isArray(receipt))return this.makePicture(rows,group,receipt,parent);
      if(!rows.length || rows.length>100 || rows.some(r=>r.key!==rows[0].key))
        throw Error("Enter 1 to 100 tasks for one item.");
      return review(rows[0].key,async pin=>{
        const {policy_version}=await client.getTools(project.id,{},{signal});
        const primary=links.primary(pin.source_id);
        const items=rows.map((row,index)=>({...pin,department:row.dept||null,
          estimated_hours:hours===""?null:Number(hours),
          change:{intent:"create",title:row.name,relation:primary||index?"related":"primary",
            owner_id:doc.can_schedule?who||null:d.user,due_date:due||null}}));
        const body={base_version:policy_version,items,scene_plan:{parent_title:group||null}};
        return {batch:true,plan:await client.previewProductionWork(body,{signal})};
      });
    },
    linkTask(keys,id,primary){
      if(keys.length!==1)throw Error("Select one item to connect.");
      return review(keys[0],async pin=>{
        const task=q.jobs().find(t=>t.id===id && t.record.can_edit);
        if(!task)throw Error("Choose an editable project task.");
        const change={intent:"link",task_id:id,task_version:task.record.version,
          relation:primary?"primary":"related"};
        return {plan:await client.previewSourceWork(doc.id,{...pin,change},{signal})};
      });
    },
  };
}

export function ConfirmItemWork({work,reload,close}){
  const {client}=usePortalSession();
  const {batch,plan,receipt}=work.proposal;
  const {submit,notice,blocked}=useCommand(async()=>{
    await reload();
    if(receipt)receipt.push({review_id:plan.review_id,base_version:plan.base_version,confirmation_id:work.commandId,undoId:crypto.randomUUID()});
    work.settle(true);
    close();
  });
  return <section className="stack">
    <h3>{plan.title}</h3>
    <ul>{plan.effects.map((line,i)=><li key={i}>{line}</li>)}</ul>
    <div className="row wrap">
      <Btn disabled={blocked} onClick={close}>Back</Btn>
      <Btn disabled={blocked} className="primary" onClick={()=>submit(opts=>{
        work.commandId=opts.requestId;
        const commit=batch?client.commitProductionWork:client.commitSourceWork;
        return commit(plan.review_id,{base_version:plan.base_version},opts);
      })}>{batch?"Confirm work links":"Confirm work link"}</Btn>
    </div>
    {notice}
  </section>;
}

export function WriterSchedule({dates,close}){
  return <form className="stack" onSubmit={e=>{
    e.preventDefault();
    const {start,due}=e.currentTarget.elements;
    if(start.value&&due.value&&start.value>due.value){
      due.setCustomValidity("Due date must follow start.");
      due.reportValidity();
      return;
    }
    dates.commit(start.value,due.value);close();
  }} onInput={e=>e.currentTarget.elements.due.setCustomValidity("")}>
    <h3>Schedule</h3>
    <label>Start<input type="date" name="start" autoFocus={dates.field==="start"} defaultValue={dates.start}/></label>
    <label>Due<input type="date" name="due" autoFocus={dates.field==="due"} defaultValue={dates.due}/></label>
    <div className="row">
      <Btn type="button" onClick={()=>{dates.commit("","");close();}}>Clear dates</Btn>
      <Btn type="submit" className="primary">Apply dates</Btn>
    </div>
  </form>;
}

export function WriterThreads({threads,close}){
  return <form className="stack" onSubmit={e=>{
    e.preventDefault();
    const names=new FormData(e.currentTarget).getAll("channel").filter(Boolean);
    threads.save(names);
    close();
  }}>
    <h3>{threads.name} · Threads</h3>
    {threads.department?<label>Default thread
      <select name="channel" defaultValue={threads.selected[0]||""}>
        <option value="">Use project default</option>
        <option value="Item only">Item only</option>
        {threads.channels.map(name=><option key={name} value={name}># {name}</option>)}
      </select></label>:<>
      <input type="search" placeholder="Find thread" onChange={e=>{
        for(const label of e.target.form.querySelectorAll("label"))
          label.hidden=!label.textContent.toLowerCase().includes(e.target.value.toLowerCase());
      }}/>
      {threads.channels.map(name=><label key={name}><input name="channel" value={name} type="checkbox" defaultChecked={threads.selected.includes(name)}/> # {name}</label>)}
    </>}
    <small>{threads.department?"Item overrides take priority.":"Clear all to keep discussion on this item."}</small>
    <Btn className="primary" type="submit">Save</Btn>
  </form>;
}
