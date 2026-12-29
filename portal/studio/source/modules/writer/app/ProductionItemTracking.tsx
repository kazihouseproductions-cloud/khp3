'use client'
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useReducer,useRef,useState,useSyncExternalStore,type CSSProperties} from 'react'
import {createPortal} from 'react-dom'
import {CalendarDays,Eye,Flag,UserRoundPlus} from 'lucide-react'
import type * as Y from 'yjs'
import {optionColor} from './choiceNames'
import {SheetChoice} from './SheetChoice'
import {stageField,stagesEnabled,assetStage,cellValue,inheritedAssetStage,productionCompletion,setAssetStage,setCell,sheetChoices,stageFilterLabel,stageFilterValue} from './sheetData'
import {imagesFor} from './visualAssets'
import './productionItemTracking.css'

export type ItemMetadataVisibility={stage:boolean;assignee:boolean;dueDate:boolean;completion?:boolean}
const fields=[['stage','Stage'],['assignee','Task'],['completion','Completion']] as const
const none:ItemMetadataVisibility={stage:false,assignee:false,dueDate:false,completion:false}
const all:ItemMetadataVisibility={stage:true,assignee:true,dueDate:true,completion:true}
const preference='cutroom.itemMetadata.visibility'
const preferenceEvent='cutroom:item-metadata-visibility'
let localFallback=''
function saved(){
  if(localFallback)return localFallback
  try{return localStorage.getItem(preference)||''}catch{return ''}
}
function subscribePreference(changed:()=>void){
  window.addEventListener('storage',changed)
  window.addEventListener(preferenceEvent,changed)
  return ()=>{window.removeEventListener('storage',changed);window.removeEventListener(preferenceEvent,changed)}
}
export function useItemMetadataVisibility():[ItemMetadataVisibility,(value:ItemMetadataVisibility)=>void]{
  const stored=useSyncExternalStore(subscribePreference,saved,()=> '')
  const value=useMemo(()=>{
    try{
      const parsed=JSON.parse(stored),assignment=parsed.assignee===true||parsed.dueDate===true
      return {stage:parsed.stage===true,assignee:assignment,dueDate:assignment,completion:parsed.completion===true}
    }catch{return none}
  },[stored])
  return [value,next=>{
    const raw=JSON.stringify(next)
    try{localStorage.setItem(preference,raw);localFallback=''}catch{localFallback=raw}
    window.dispatchEvent(new Event(preferenceEvent))
  }]
}
export function ItemMetadataToggle({value,onChange}:{value:ItemMetadataVisibility;onChange:(value:ItemMetadataVisibility)=>void}){
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),id=useId()
  const [point,place]=useState<{left:number;top?:number;bottom?:number}|null>(null)
  const opened=point!==null
  useLayoutEffect(()=>{
    if(!opened)return
    panel.current?.querySelector('input')?.focus({preventScroll:true})
    const outside=(e:Event)=>{if(!panel.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))place(null)}
    const resize=()=>place(null)
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true)
    document.addEventListener('scroll',outside,true);window.addEventListener('resize',resize)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);document.removeEventListener('scroll',outside,true);window.removeEventListener('resize',resize)}
  },[opened])
  return <><button ref={trigger} className="item-fields-toggle" type="button" aria-label="Card details" title="Choose which stage and completion details appear on cards" aria-expanded={opened} aria-haspopup="dialog" aria-controls={opened?id:undefined} onClick={e=>{
    e.stopPropagation();if(opened){place(null);return}
    const b=e.currentTarget.getBoundingClientRect(),up=window.innerHeight-b.bottom<190&&b.top>window.innerHeight-b.bottom
    place({left:Math.max(6,Math.min(b.left,window.innerWidth-176)),...(up?{bottom:window.innerHeight-b.top+4}:{top:b.bottom+4})})
  }}><Eye size={15} aria-hidden/></button>
    {point&&createPortal(<div ref={panel} id={id} role="dialog" aria-label="Card details" className="item-fields-menu" style={point}
      onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{
        e.stopPropagation();if(e.key==='Escape'){e.preventDefault();place(null);trigger.current?.focus({preventScroll:true})}
      }}>{fields.map(([key,label])=><label key={key}><input type="checkbox" checked={value[key]} onChange={e=>onChange(key==='assignee'?{...value,assignee:e.target.checked,dueDate:e.target.checked}:{...value,[key]:e.target.checked})}/>{label}</label>)}<footer><button type="button" onClick={()=>onChange(all)} disabled={fields.every(([key])=>value[key])}>Show all</button><button type="button" onClick={()=>onChange(none)} disabled={fields.every(([key])=>!value[key])}>Hide all</button></footer></div>,document.body)}</>
}

export function CompletionPercent({doc,assetKeys}:{doc:Y.Doc;assetKeys:string[]}){
  const {done,total,percent}=productionCompletion(doc,assetKeys)
  return total?<span className="item-completion" title={done+' of '+total+' complete'} aria-label={percent+' percent complete, '+done+' of '+total}>{percent}%</span>:null
}
export function StageFilter({doc,value,change,category}:{category?:string;doc:Y.Doc;value:string;change:(value:string)=>void}){
  const options=sheetChoices(doc,category?'Stage/'+category:'Stage')
  const special=['','@complete','@incomplete','@empty'].includes(value)
  const current=special?value:stageFilterValue(stageFilterLabel(doc,value)||value)
  return <select aria-label="Filter by stage" title="Filter by stage" value={current} onChange={e=>change(e.target.value)}>
    <option value="">All stages</option><option value="@complete">Complete</option><option value="@incomplete">Incomplete</option><option value="@empty">No stage</option>
    <optgroup label="Stages">{!special&&!options.some(name=>stageFilterValue(name)===current)&&<option value={current} disabled>{stageFilterLabel(doc,value)||'Removed stage'}</option>}{options.map(name=><option key={name} value={stageFilterValue(name)}>{name}</option>)}</optgroup>
  </select>
}

const dateFormat=new Intl.DateTimeFormat('en',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
function readableDate(raw:string){
  const date=new Date(raw+'T00:00:00Z')
  return Number.isNaN(date.getTime())?raw:dateFormat.format(date)
}
function artworkStage(doc:Y.Doc,key:string){return inheritedAssetStage(doc,key,imagesFor(doc,key)[0]?.stage)}
export const hasItemMetadata=(fields:ItemMetadataVisibility)=>fields.stage||fields.assignee||fields.dueDate
export function compactDueDate(raw:string){
  const match=/^\d{4}-(\d{2})-(\d{2})$/.exec(raw)
  return match?Number(match[1])+'/'+Number(match[2]):raw
}
type MetadataProps={doc:Y.Doc;assetKey:string;visible:ItemMetadataVisibility;readOnly?:boolean}
function MetadataValues({doc,assetKey,visible,readOnly=true}:MetadataProps){
  const subscribe=useCallback((changed:()=>void)=>{doc.on('update',changed);return ()=>{doc.off('update',changed)}},[doc])
  const read=()=>{
    const override=visible.stage?assetStage(doc,assetKey):''
    const stage=visible.stage&&!override?artworkStage(doc,assetKey):''
    return JSON.stringify([override,stage,visible.stage?optionColor(doc,stageField(doc,assetKey),override||stage):'',visible.assignee?cellValue(doc,assetKey,'Assigned to'):'',visible.dueDate?cellValue(doc,assetKey,'Due date'):'',visible.stage&&doc.getMap('sheetStages').has(assetKey)])
  }
  const encoded=useSyncExternalStore(subscribe,read,read)
  const [override,inherited,tint,person,due,explicit]=useMemo(()=>JSON.parse(encoded) as [string,string,string,string,string,boolean],[encoded])
  const stage=override||inherited
  const hasValues=!!(stage||person||due)
  if(!hasValues&&readOnly)return null
  const hasAssignment=!!(person||due)
  return <span className="production-item-metadata" data-empty={!hasValues||undefined} role="group" aria-label="Item tracking">
    {visible.stage&&stagesEnabled(doc,stageField(doc,assetKey))&&(!readOnly||stage)&&<span className="production-stage-pill" data-empty={!stage||undefined} data-filled={!!stage||undefined} title={stage?'Stage: '+stage:'Set stage'} style={{'--pill-tint':tint} as CSSProperties}>
      <SheetChoice doc={doc} field={stageField(doc,assetKey)} title="Stage" label="Item stage" value={override} inherited={inherited} clearSelected={!explicit}
        placeholder="" emptyIcon={<Flag size={13} aria-hidden/>} options={()=>sheetChoices(doc,stageField(doc,assetKey))} readOnly={readOnly} change={value=>setAssetStage(doc,assetKey,value)}/>
    </span>}
    {((visible.assignee||visible.dueDate)&&(!readOnly||hasAssignment))&&<span className="tracking-assignment" data-empty={!hasAssignment||undefined}>
      {visible.assignee&&(!readOnly||person)&&<span className="tracking-person" data-empty={!person||undefined} title={person||'Set assignee'}>
        <SheetChoice doc={doc} field="Assigned to" title="Assigned to" label="Item assignee" value={person} placeholder="" emptyIcon={<UserRoundPlus size={14} aria-hidden/>}
          options={()=>sheetChoices(doc,'Assigned to')} readOnly={readOnly} change={value=>setCell(doc,assetKey,'Assigned to',value)}/>
      </span>}
      {visible.dueDate&&(!readOnly||due)&&<span className="tracking-date" data-empty={!due||undefined} title={due?'Due '+readableDate(due):'Set due date'}>
        {due?<time dateTime={due}>{compactDueDate(due)}</time>:<CalendarDays size={13} aria-hidden/>}
        {!readOnly&&<input type="date" aria-label="Item due date" value={due} onPointerDown={e=>e.stopPropagation()} onClick={e=>{
          e.stopPropagation();try{e.currentTarget.showPicker?.()}catch{/* Native keyboard input remains available. */}
        }} onKeyDown={e=>e.stopPropagation()} onChange={e=>{if(e.currentTarget.validity?.valid!==false)setCell(doc,assetKey,'Due date',e.currentTarget.value)}}/>}
      </span>}
    </span>}
  </span>
}
export function ProductionItemMetadata(props:MetadataProps){
  return hasItemMetadata(props.visible)?<MetadataValues {...props}/>:null
}

export function ProductionItemTracking({doc,assetKey,readOnly}:{doc:Y.Doc;assetKey:string;readOnly:boolean}){
  const [,update]=useReducer(n=>n+1,0)
  useEffect(()=>{const changed=()=>update();doc.on('update',changed);return ()=>{doc.off('update',changed)}},[doc])
  const stages=sheetChoices(doc,stageField(doc,assetKey)),people=sheetChoices(doc,'Assigned to')
  const stage=assetStage(doc,assetKey),inherited=artworkStage(doc,assetKey)
  const person=cellValue(doc,assetKey,'Assigned to'),due=cellValue(doc,assetKey,'Due date')
  return <section className="production-item-tracking" aria-label="Production tracking">
    <div className="qItemLinks">{!readOnly&&<button type="button" onClick={()=>parent.qStudio.jumpItem(assetKey,"Make")} title="Make task" aria-label="Make task"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="1" y="4" width="10" height="11" rx="2"/><path d="m3 9 2 2 5-6M13 6h6m-6 4h6m-6 4h6"/></svg></button>}
    <button type="button" onClick={()=>parent.qStudio.jumpItem(assetKey,"Messages")}># Discussion</button>
    <button type="button" onClick={()=>parent.qStudio.jumpItem(assetKey,"SceneFlow")}>SceneFlow</button></div>
    <div className="production-tracking-fields">
      <div><span>Completion</span><select aria-label="Item completion" disabled={readOnly} value={String(doc.getMap('itemCompletion').get(assetKey)??'auto')} onChange={e=>e.target.value==='auto'?doc.getMap('itemCompletion').delete(assetKey):doc.getMap('itemCompletion').set(assetKey,e.target.value==='true')}><option value="auto">From stage · {productionCompletion(doc,[assetKey]).percent}%</option><option value="true">100%</option><option value="false">0%</option></select></div>{stagesEnabled(doc,stageField(doc,assetKey))&&<div><span>Stage</span><SheetChoice doc={doc} field={stageField(doc,assetKey)} title="Stage" label="Item stage" value={stage} inherited={inherited}
        clearSelected={!doc.getMap('sheetStages').has(assetKey)} placeholder={readOnly?'Not started':'Set stage'} options={stages} readOnly={readOnly} change={v=>setAssetStage(doc,assetKey,v)}/></div>}
      <div><span>Assigned to</span><SheetChoice doc={doc} field="Assigned to" title="Assigned to" label="Item assignee" value={person} placeholder="Unassigned"
        options={people} readOnly={readOnly} change={v=>setCell(doc,assetKey,'Assigned to',v)}/></div>
      <div><span>Due date</span>{readOnly?(due?<time dateTime={due}>{readableDate(due)}</time>:<span className="tracking-empty">No due date</span>):
        <input type="date" aria-label="Item due date" value={due} onChange={e=>{if(e.currentTarget.validity?.valid!==false)setCell(doc,assetKey,'Due date',e.target.value)}}/>}</div>
    </div>

  </section>
}
