'use client'
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {ArrowDown,ArrowUp,Plus,X} from 'lucide-react'
import {activeDepartments} from './departments'
import {actorCredit,changeSeriesStorage,creditKey,defaultActorId,type ReportEpisode,type Series,type SeriesLibrary} from './seriesData'
import {availableScripts,saveEpisodePerformer,type EpisodeEntry,type SeriesContext} from './seriesScripts'
import {visualInventory} from './visualAssets'
import {presentationName} from './assetNames'

type Props={context:SeriesContext;storageKey:string;library:SeriesLibrary;series?:Series;episodes:ReportEpisode[];issues:string[];refresh:()=>void;close:()=>void}
type Change=(transform:(series:Series)=>void)=>Promise<boolean>
function SeriesName({name,commit}:{name:string;commit:(name:string)=>void}){
  const [value,type]=useState(name)
  useEffect(()=>type(name),[name])
  function save(){const next=value.trim();if(next&&next!==name)commit(next);else type(name)}
  return <input className="series-title" aria-label="Series name" value={value} maxLength={120} onChange={e=>type(e.target.value)} onBlur={save} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}}/>
}
function EpisodeList({series,change,entries,episodes,currentId,unlink}:{series:Series;change:Change;entries:EpisodeEntry[];episodes:ReportEpisode[];currentId:string;unlink:(id:string)=>void}){
  const options=entries.filter(ep=>!series.episodes.includes(ep.id))
  const titles=new Map(episodes.map(ep=>[ep.id,ep.title]))
  function move(id:string,over:string){
    if(id===over)return
    void change(s=>{const from=s.episodes.indexOf(id),to=s.episodes.indexOf(over);if(from<0||to<0)return
      s.episodes.splice(from,1);s.episodes.splice(to,0,id)})
  }
  return <div className="series-episode-settings"><ol aria-label="Episode order">
    {series.episodes.map((id,i)=><li key={id} draggable onDragStart={e=>{e.dataTransfer.setData('application/x-cutroom-episode',id);e.dataTransfer.effectAllowed='move'}}
      onDragOver={e=>{if(e.dataTransfer.types.includes('application/x-cutroom-episode'))e.preventDefault()}}
      onDrop={e=>{const old=e.dataTransfer.getData('application/x-cutroom-episode');if(old){e.preventDefault();move(old,id)}}}>
      <span>{i+1}</span><div>{titles.get(id)||'Unavailable episode'}{id===currentId&&<small>Open screenplay</small>}</div>
      <button type="button" disabled={!i} title="Move earlier" aria-label={'Move episode '+(i+1)+' earlier'} onClick={()=>move(id,series.episodes[i-1])}><ArrowUp size={14}/></button>
      <button type="button" disabled={i===series.episodes.length-1} title="Move later" aria-label={'Move episode '+(i+1)+' later'} onClick={()=>move(id,series.episodes[i+1])}><ArrowDown size={14}/></button>
      <button type="button" title="Unlink episode" aria-label={'Unlink episode '+(i+1)} onClick={()=>unlink(id)}><X size={14}/></button>
    </li>)}
  </ol><label className="series-field">Add episode<select value="" aria-label="Add episode" onChange={e=>{
    const id=e.target.value;if(id)void change(s=>{if(!s.episodes.includes(id))s.episodes.push(id)})
  }}><option value="">Choose a screenplay…</option>{options.map(ep=><option key={ep.id} value={ep.id}>{ep.title} · {ep.source}</option>)}</select></label></div>
}
function Casting({context,series,episodes,change,refresh}:{context:SeriesContext;series?:Series;episodes:ReportEpisode[];change:Change;refresh:()=>void}){
  const [epId,selectEpisode]=useState(context.projectId),ep=episodes.find(e=>e.id===epId)||episodes[0]
  const [roleId,selectRole]=useState(''),[actor,typeActor]=useState(''),[source,selectSource]=useState(''),[newName,typeName]=useState(''),[creating,create]=useState(false)
  const [busy,wait]=useState(false),[notice,report]=useState('')
  const inventory=ep?visualInventory(ep.doc).items:undefined
  const actors=[...(inventory?.values()||[])].filter(a=>a.category==='Actors').sort((a,b)=>a.name.localeCompare(b.name))
  const roles=[...(inventory?.values()||[])].filter(a=>a.category==='Cast').sort((a,b)=>a.name.localeCompare(b.name))
  const role=roles.find(r=>r.key===roleId)||roles[0],savedKey=role&&ep?.doc.getMap<string>('castPerformers').get(role.key)
  const assigned=(savedKey&&inventory?.get(savedKey)?.name)||''
  useEffect(()=>{typeActor(assigned);report('')},[ep?.id,role?.key,assigned])
  const credits=useMemo(()=>{
    const options=new Map<string,{name:string;episode:string}>()
    for(const episode of episodes)for(const item of visualInventory(episode.doc).items.values()){
      if(item.category!=='Actors')continue
      const credit=actorCredit(series,episode,item.key,item.name)
      if(!options.has(credit.id))options.set(credit.id,{name:credit.name,episode:episode.title})
    }
    return [...options].sort((a,b)=>a[1].name.localeCompare(b[1].name)||a[0].localeCompare(b[0]))
  },[series,episodes,inventory])
  const actorItem=actors.find(a=>a.key===source)||actors[0]
  const target=ep&&actorItem&&series?.credits[creditKey(ep,actorItem.key)]||''
  async function assign(e:FormEvent){
    e.preventDefault();if(!ep||!role||busy||ep.readOnly)return
    wait(true);report('')
    try{await saveEpisodePerformer(context,ep.id,role.key,actor);refresh();report('Casting saved in '+ep.title+'.')}
    catch(error){report(error instanceof Error?error.message:'Casting could not be saved.')}
    finally{wait(false)}
  }
  function alias(id:string,name?:string){
    if(!ep||!actorItem)return
    const key=creditKey(ep,actorItem.key)
    void change(s=>{if(id){s.credits[key]=id;if(name)s.actors[id]=name}else delete s.credits[key]}).then(ok=>{if(ok){create(false);typeName('')}})
  }
  if(!ep)return <p>No readable episodes.</p>
  const actorDepartment=activeDepartments(ep.doc).includes('Actors')
  return <div className="series-casting"><label className="series-field">Episode<select value={ep.id} aria-label="Casting episode" onChange={e=>{selectEpisode(e.target.value);selectRole('');selectSource('');create(false);report('')}}>
    {episodes.map(e=><option key={e.id} value={e.id}>{e.number}. {e.title}</option>)}</select></label>
    <fieldset><legend>Episode casting</legend>
      {roles.length?<form onSubmit={assign}>
        <label className="series-field">Character<select aria-label="Character to cast" value={role?.key||''} onChange={e=>selectRole(e.target.value)}>
          {roles.map(r=><option key={r.key} value={r.key}>{presentationName(r.name)}</option>)}</select></label>
        <label className="series-field">Played by<input list="cutroom-series-actor-names" value={actor} placeholder="Unassigned" maxLength={120} disabled={ep.readOnly||!actorDepartment||busy} onChange={e=>typeActor(e.target.value)}/></label>
        <datalist id="cutroom-series-actor-names">{[...new Set([...actors.map(a=>a.name),...credits.map(c=>c[1].name)])].map(name=><option key={name} value={name}/>)}</datalist>
        {!ep.readOnly&&actorDepartment&&<button type="submit" disabled={busy||actor.trim()===assigned} className="series-action">Save casting</button>}
        {ep.readOnly?<small>View-only episode</small>:!actorDepartment?<small>Add Actors in this episode’s Departments to assign roles.</small>:null}
      </form>:<p>No cast in this episode.</p>}
    </fieldset>
    {series&&actors.length>0&&<fieldset><legend>Series voice actor</legend>
      <label className="series-field">Episode credit<select aria-label="Episode actor credit" value={actorItem?.key||''} onChange={e=>{selectSource(e.target.value);create(false)}}>
        {actors.map(a=><option key={a.key} value={a.key}>{presentationName(a.name)}</option>)}</select></label>
      <label className="series-field">Report as<select aria-label="Series voice actor" value={creating?'@new':target} onChange={e=>{
        if(e.target.value==='@new'){create(true);typeName(actorItem?.name||'');return}
        const entry=credits.find(([id])=>id===e.target.value);alias(e.target.value,entry?.[1].name)
      }}><option value="">Use episode name</option>{credits.filter(([id])=>id!==defaultActorId(actorItem?.name||'')||id===target).map(([id,entry])=><option key={id} value={id}>{presentationName(entry.name)} · {entry.episode}</option>)}
        <option value="@new">Create a separate actor…</option></select></label>
      {creating&&<form className="series-new" onSubmit={e=>{e.preventDefault();if(newName.trim())alias('actor:'+crypto.randomUUID(),newName.trim())}}>
        <input autoFocus aria-label="Series actor name" maxLength={120} value={newName} onChange={e=>typeName(e.target.value)}/><button type="submit" disabled={!newName.trim()}>Create</button>
        <button type="button" onClick={()=>create(false)}>Cancel</button></form>}
      <small>Matching credit names share a report. Link alternate names here, or create separate identities.</small>
    </fieldset>}
    {notice&&<p role="status">{notice}</p>}
  </div>
}
export function SeriesSetup({context,storageKey,library,series,episodes,issues,refresh,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null),[tab,setTab]=useState<'episodes'|'casting'>('episodes')
  const [entries,setEntries]=useState<EpisodeEntry[]>([]),[listIssues,setListIssues]=useState<string[]>([]),[error,report]=useState(''),[tick,retry]=useState(0)
  const [creating,create]=useState(false),[newName,nameNew]=useState('')
  useLayoutEffect(()=>{
    const el=dialog.current;if(!el)return
    const before=document.activeElement instanceof HTMLElement?document.activeElement:null
    if(el.showModal)el.showModal();else el.setAttribute('open','')
    return ()=>{el.close?.();if(before?.isConnected)before.focus({preventScroll:true})}
  },[])
  useEffect(()=>{let live=true
    void availableScripts(context).then(result=>{if(live){setEntries(result.entries);setListIssues(result.issues)}})
    return ()=>{live=false}
  },[context,tick])
  async function edit(fn:(data:SeriesLibrary)=>void){
    try{await changeSeriesStorage(storageKey,fn);report('');return true}
    catch(e){report(e instanceof Error?e.message:'Could not update this series.');return false}
  }
  const change:Change=transform=>edit(data=>{
    const current=data.series.find(s=>s.id===series?.id)
    if(!current)throw Error('This series is no longer available.')
    transform(current)
  })
  function useSeries(id:string){
    void edit(data=>{
      if(id){const chosen=data.series.find(s=>s.id===id);if(!chosen)throw Error('Series unavailable.')
        if(!chosen.episodes.includes(context.projectId))chosen.episodes.push(context.projectId)}
      data.choices[context.projectId]=id
    })
  }
  function make(e:FormEvent){
    e.preventDefault();const name=newName.trim();if(!name)return
    const id=crypto.randomUUID();void edit(data=>{data.series.push({id,name,episodes:[context.projectId],actors:{},credits:{}});data.choices[context.projectId]=id}).then(ok=>{if(ok){create(false);nameNew('')}})
  }
  return createPortal(<dialog ref={dialog} className="series-dialog" aria-label="Series and episodes" onCancel={e=>{e.preventDefault();close()}}>
    <header><h2>Series and episodes</h2><button type="button" aria-label="Close series settings" onClick={close}><X size={18}/></button></header>
    <div className="series-body"><div className="series-picker"><label className="series-field">Report scope<select value={series?.id||''} aria-label="Report series" onChange={e=>useSeries(e.target.value)}>
      <option value="">This screenplay</option>{library.series.map(s=><option key={s.id} value={s.id}>{s.episodes.includes(context.projectId)?s.name:'Join '+s.name}</option>)}
    </select></label><button type="button" title="New series" aria-label="New series" onClick={()=>create(!creating)}><Plus size={15}/></button></div>
    {creating&&<form className="series-new" onSubmit={make}><input autoFocus aria-label="New series name" placeholder="Series name" value={newName} maxLength={120} onChange={e=>nameNew(e.target.value)}/>
      <button type="submit" disabled={!newName.trim()}>Create series</button></form>}
    {series&&<SeriesName name={series.name} commit={value=>void change(s=>{s.name=value})}/>}
    <nav aria-label="Series settings"><button type="button" aria-pressed={tab==='episodes'} onClick={()=>setTab('episodes')}>Episodes</button><button type="button" aria-pressed={tab==='casting'} onClick={()=>setTab('casting')}>Voice actors</button></nav>
    {tab==='casting'?<Casting context={context} series={series} episodes={episodes} change={change} refresh={refresh}/>:
      series?<EpisodeList series={series} change={change} entries={entries} episodes={episodes} currentId={context.projectId} unlink={id=>void change(s=>{s.episodes=s.episodes.filter(ep=>ep!==id)})}/>:<p>Create a series to report across screenplays.</p>}
    {(issues.length>0||listIssues.length>0)&&<p role="status">{[...listIssues,...issues].join(' ')} <button type="button" onClick={()=>{retry(n=>n+1);refresh()}}>Retry</button></p>}
    {error&&<p role="alert">{error}</p>}
    <footer>Series order and voice-actor credit links are saved in this browser.</footer></div>
  </dialog>,document.body)
}
