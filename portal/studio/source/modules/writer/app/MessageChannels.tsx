'use client'
import {useEffect,useId,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {AtSign,Bookmark,Inbox,ListChecks,Hash,MessageSquare,Plus,Users,X} from 'lucide-react'
import {addGroupPeople,cleanGroupName,createGroup,editableGroupRules,editGroupRules,groupLabel,groupSpace,groupWithName,joinedAt,projectGroups,renameGroup,setGroupSpace,type RuleEdit} from './messageGroups'
import {activeDepartments,departmentName} from './departments'
import {visualInventory} from './visualAssets'
import {presentationName} from './assetNames'
import type {Writer} from './revisions'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'
import {loadProjectMembers,useProjectMembers} from './projectMembers'
import {canUsePrivateGroups,PrivateGroupChannels,PrivateGroupCreate} from './PrivateGroups'
import './messageChannels.css'

export type MessageLane={kind:'project'|'inbox'|'mine'|'saved'|'tasks'}|{kind:'group'|'tag'|'private';id:string}

export function GroupEditor({doc,me,group,onDone,cancel}:{doc:Y.Doc;me:Writer;group?:string;onDone:(group:string)=>void;cancel:()=>void}){
  const [initial]=useState(()=>({name:group?groupLabel(doc,group)||'':'',space:group?groupSpace(doc,group):'',rules:group?editableGroupRules(doc,group):[]}))
  const [name,setName]=useState(initial.name),[space,setSpace]=useState(initial.space)
  const [rules,setRules]=useState<RuleEdit[]>(initial.rules),[added,setAdded]=useState<string[]>([])
  const [error,report]=useState(''),[saving,setSaving]=useState(false),active=useRef(true)
  const roster=useProjectMembers(doc,me),spaceList=useId()
  useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
  const available=roster.people.filter(p=>p.id!==me.id&&!added.includes(p.id)&&(!group||!joinedAt(doc,group,p)))
  const members=roster.people.filter(p=>p.id===me.id&&!group||!!group&&joinedAt(doc,group,p))
  const spaces=[...new Set(projectGroups(doc).map(g=>g.space).filter(Boolean))].sort((a,b)=>a.localeCompare(b))
  const departments=activeDepartments(doc),inventory=visualInventory(doc).items
  function newRule():RuleEdit{return {key:crypto.randomUUID(),event:'artwork',department:departments.includes('Props')?'Props':departments[0]||''}}
  function patch(key:string,change:Partial<RuleEdit>){setRules(old=>old.map(row=>row.key===key?{...row,...change}:row))}
  async function save(){
    if(saving||!writableDiscussion(doc,me))return
    const label=cleanGroupName(name),other=groupWithName(doc,name)
    if(!label||label.length>64){report('Enter a group name of up to 64 characters.');return}
    if(other&&other!==group){report('A group already has that name.');return}
    if(rules.some(rule=>!rule.department)){report('Choose a department for each rule.');return}
    const signatures=rules.map(r=>JSON.stringify([r.event||'artwork',r.department,r.assetKey||'']))
    if(new Set(signatures).size!==signatures.length){report('Each rule must use a different activity, department or item.');return}
    setSaving(true);report('')
    try{
      const people=added.length?await loadProjectMembers(doc,me):roster.people
      if(!active.current||!writableDiscussion(doc,me))return
      if(added.some(id=>!people.some(p=>p.id===id))){roster.refresh();report('A selected person no longer has project access. Remove them to continue.');return}
      let id=group||''
      doc.transact(()=>{
        if(id){
          if(groupLabel(doc,id)===undefined||(label!==initial.name&&!renameGroup(doc,id,label,me))){id='';return}
        }else{
          if(groupWithName(doc,label))return
          id=createGroup(doc,label,me)
        }
        if(!id)return
        if(space!==initial.space)setGroupSpace(doc,id,space,me)
        editGroupRules(doc,id,initial.rules,rules,me)
        if(added.length)addGroupPeople(doc,id,me,added,people)
      },editorOrigin)
      if(id)onDone(id);else report('The group changed. Check its name and try again.')
    }catch(failure){if(active.current)report(failure instanceof Error?failure.message:'Could not save the group.')}
    finally{if(active.current)setSaving(false)}
  }
  return <form className="channel-create group-editor" onSubmit={e=>{e.preventDefault();void save()}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();cancel()}}}>
    <div className="group-identity"><label>Group name<input autoFocus required aria-label="Group name" maxLength={64} value={name} onChange={e=>{setName(e.target.value);report('')}}/></label>
      <label>Space<input aria-label="Group space" placeholder="No space" list={spaceList} value={space} maxLength={64} onChange={e=>setSpace(e.target.value)}/><datalist id={spaceList}>{spaces.map(s=><option key={s} value={s}/>)}</datalist></label></div>
    <fieldset><legend>People</legend>
      <div className="group-member-list">{members.map(p=><span key={p.id} title={p.id}>{p.name}</span>)}
        {added.map(id=><button type="button" key={id} aria-label={'Remove '+id+' from selection'} onClick={()=>setAdded(prev=>prev.filter(p=>p!==id))}>{roster.people.find(p=>p.id===id)?.name||id}<X size={12}/></button>)}</div>
      <select aria-label="Add project member" value="" disabled={roster.loading||!available.length} onChange={e=>{if(e.target.value)setAdded([...added,e.target.value])}}>
        <option value="">{roster.loading?'Loading project members…':available.length?'Add a project member…':'No other project members'}</option>
        {available.map(p=><option key={p.id} value={p.id}>{p.name}{p.name!==p.id?' · '+p.id:''}</option>)}</select>
      {roster.error&&<div className="group-roster-error" role="status">Could not load project members. <button type="button" onClick={roster.refresh}>Retry</button></div>}
    </fieldset>
    <fieldset className="group-propagator"><legend>Propagator</legend>
      {!rules.length?<label>Activity<select aria-label="Group activity" value="manual" onChange={e=>setRules([{...newRule(),event:e.target.value==='feedback'?'feedback':'artwork'}])}>
        <option value="manual">Messages only</option><option value="uploads">Artwork uploads and updates</option><option value="feedback">Comments and replies</option>
      </select></label>:rules.map((rule,i)=>{
        const items=[...inventory.values()].filter(item=>item.category===rule.department).sort((a,b)=>a.name.localeCompare(b.name))
        const suffix=i?' '+(i+1):''
        return <div className="group-rule" key={rule.key}>
          <label>Activity<select aria-label={'Group activity'+suffix} value={rule.event==='feedback'?'feedback':'uploads'} onChange={e=>patch(rule.key,{event:e.target.value==='feedback'?'feedback':'artwork'})}>
            <option value="uploads">Artwork uploads and updates</option><option value="feedback">Comments and replies</option></select></label>
          <label>Department<select aria-label={'Group department'+suffix} value={rule.department} onChange={e=>patch(rule.key,{department:e.target.value,assetKey:undefined})}>
            {[...new Set([...(rule.department?[rule.department]:[]),...departments])].map(id=><option key={id} value={id}>{departmentName(doc,id)}</option>)}</select></label>
          <label>Item<select aria-label={'Group item'+suffix} value={rule.assetKey||''} onChange={e=>patch(rule.key,{assetKey:e.target.value||undefined})}>
            <option value="">All items</option>{rule.assetKey&&!items.some(item=>item.key===rule.assetKey)&&<option value={rule.assetKey}>Previously selected item</option>}
            {items.map(item=><option key={item.key} value={item.key}>{presentationName(item.name)}</option>)}</select></label>
          <button type="button" className="group-remove-rule" aria-label={'Remove rule '+(i+1)} title="Remove rule" onClick={()=>setRules(rows=>rows.filter(r=>r.key!==rule.key))}><X size={15}/></button>
        </div>
      })}
      {!!rules.length&&<button className="group-add-rule" type="button" onClick={()=>setRules([...rules,newRule()])}><Plus size={13}/>Add rule</button>}
    </fieldset>
    {error&&<small role="alert">{error}</small>}
    <div className="channel-create-actions"><button type="submit" disabled={saving||!name.trim()}>{saving?'Saving…':group?'Apply':'Create group'}</button><button type="button" onClick={cancel}>Cancel</button></div>
  </form>
}

function NewGroup({doc,me,close,choose}:{doc:Y.Doc;me:Writer;close:()=>void;choose:(lane:MessageLane)=>void}){
  const [visibility,setVisibility]=useState('project'),dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current
    if(node&&!node.open){if(node.showModal)node.showModal();else node.setAttribute('open','')}
    return ()=>node?.close?.()
  },[])
  return <dialog ref={dialog} aria-label="Create a group" className="group-dialog" onCancel={e=>{e.preventDefault();close()}}>
    <header><h3>Create a group</h3><button type="button" aria-label="Close group settings" onClick={close}><X size={17}/></button></header>
    {canUsePrivateGroups(doc,me)&&<label className="group-visibility">Visibility<select value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="project">Project</option><option value="private">Private</option></select></label>}
    {visibility==='private'?<PrivateGroupCreate doc={doc} me={me} onDone={id=>choose({kind:'private',id})} cancel={close}/>:<GroupEditor doc={doc} me={me} onDone={id=>choose({kind:'group',id})} cancel={close}/>}
  </dialog>
}

export function MessageChannels({doc,me,readOnly,lane,choose,tags,unread}:{doc:Y.Doc;me:Writer;readOnly:boolean;lane:MessageLane;choose:(next:MessageLane)=>void;tags:string[];unread:number}){
  const [adding,show]=useState(false)
  const groups=projectGroups(doc)
  const spaces=['',...[...new Set(groups.map(g=>g.space).filter(Boolean))].sort((a,b)=>a.localeCompare(b))]
  function pick(next:MessageLane){choose(next);show(false)}
  return <nav className="message-channels" aria-label="Messaging channels">
    <div className="channel-shortcuts">{([{kind:'inbox',label:'Inbox',Icon:Inbox},{kind:'project',label:'Project activity',Icon:MessageSquare},{kind:'mine',label:'My threads',Icon:AtSign},{kind:'tasks',label:'Tasks',Icon:ListChecks},{kind:'saved',label:'Saved images',Icon:Bookmark}] as const).map(({kind,label,Icon})=><button type="button" key={kind} aria-pressed={lane.kind===kind} onClick={()=>pick({kind})}><Icon size={15}/>{label}{kind==='inbox'&&unread>0&&<small className="msg-unread-count" aria-label={unread+' unread'}>{unread>99?'99+':unread}</small>}</button>)}</div>
    <div className="channel-group-heading"><strong>Groups</strong>{!readOnly&&<button type="button" aria-label="Create a group" title="Create a group" aria-expanded={adding} onClick={()=>show(!adding)}><Plus size={15}/></button>}</div>
    {adding&&!readOnly&&<NewGroup doc={doc} me={me} close={()=>show(false)} choose={pick}/>}
    {spaces.map(space=><div className="channel-space" key={space} role="group" aria-label={space||'Project groups'}>{space&&<h4>{space}</h4>}
      {groups.filter(group=>group.space===space).map(group=><button type="button" key={group.id} aria-pressed={lane.kind==='group'&&lane.id===group.id} onClick={()=>pick({kind:'group',id:group.id})}><Users size={14}/><span>{group.name}</span>{joinedAt(doc,group.id,me)&&<small>Joined</small>}</button>)}
    </div>)}
    <PrivateGroupChannels doc={doc} me={me} readOnly={readOnly} hideCreate selected={lane.kind==='private'?lane.id:''} choose={id=>pick({kind:'private',id})}/>
    {tags.length>0&&<><div className="channel-group-heading"><strong>Hashtags</strong></div>{tags.map(tag=><button type="button" key={tag} aria-pressed={lane.kind==='tag'&&lane.id===tag} onClick={()=>pick({kind:'tag',id:tag})}><Hash size={14}/>{tag}</button>)}</>}
  </nav>
}
