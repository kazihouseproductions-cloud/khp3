'use client'
import {sceneDisplayName} from './sceneNames'
import {SceneCardBoard} from './ProjectMoodBoard'
import {writeBoardDrag} from './projectBoardDrag'
import {FramedPhoto} from './PhotoPresentation'
import { useContext, useEffect, useId, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react'
import { ChevronsLeft, ChevronsRight, FileText, Image as ImageIcon, Plus, SlidersHorizontal } from 'lucide-react'
import * as Y from 'yjs'
import { blocksOf, editorOrigin, insertAfterBlock, makeBlock, moveScene, type ScriptBlock } from './model'
import { type Entry, pageRange, screenplayLayout, type SceneSpan } from './sceneLayout'
import { fontStack, returnElement, sceneColor } from './writing'
import {editCardParagraph} from './passageEdits'
export {editCardParagraph} from './passageEdits'
import { writerSetting, type Revision } from './revisions'
import { WriterContext } from './RevisionSwitch'
import { attachFiles, useOpenAsset } from './VisualDetails'
import { AssetName } from './AssetName'
import { presentationName } from './assetNames'
import { departmentRemoved, normalizeElement } from './catalog'
import {departmentColor} from './departmentColors'
import {activeDepartments,departmentName} from './departments'
import { pageLength, sceneCardHeading } from './scenePresentation'
export { pageLength } from './scenePresentation'
import { sceneKey, visualInventory, type VisualAsset } from './visualAssets'
import { SceneSummary } from './SceneSummary'
import {CardAssets} from './CardAssets'
import {frameChoices,sceneArt,sceneCover} from './sceneCover'
import {cardControl,touchCardDrag} from './cardDrag'
import {beatText} from './beatSheet'
import {sceneColors} from './writing'
import {SummarySourceOptions,beatChoice,projectChoice} from './SummarySourceOptions'
import {sourceSummary} from './sceneSynopsis'
import {summaryDocuments,findSummaryDocument,summarySections,matchSummarySection} from './summaryDocuments'
import { fieldText, replaceSharedText, writeField, type TreatmentRow } from './treatments'
import {cardModes as modes,useCardDisplay,type CardDisplay as Settings,type CardMode as Mode} from './sceneCardDisplay'
import './sceneCards.css'

export const editText = replaceSharedText
export function SharedField({row,name,label,placeholder,single=false,readOnly}:{
  row:Y.Map<unknown>;name:string;label:string;placeholder?:string;single?:boolean;readOnly:boolean
}) {
  const shared={'aria-label':label,placeholder,readOnly,value:fieldText(row,name),
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{if(!readOnly)writeField(row,name,e.target.value)}}
  return single ? <input className="tp-inline-field tp-inline-title" {...shared}/> : <textarea className="tp-inline-field" rows={3} {...shared}/>
}
const sceneLabel = (scene:SceneSpan) => scene.number?'Scene '+scene.number:scene.heading||'Untitled scene'
type Composition={base:string;positions:Y.RelativePosition[]}
function CardParagraph({entry,readOnly,revision,append}:{entry:Entry;readOnly:boolean;revision?:Revision;append:(entry:Entry)=>void}) {
  const [pending,setPending]=useState<string|null>(null),[conflict,setConflict]=useState(false)
  const composition=useRef<Composition|null>(null),finishedComposition=useRef<string|null>(null),dirty=useRef(false),value=entry.text.toString()
  const runs=entry.text.toDelta() as {insert:string;attributes?:Record<string,unknown>}[]
  const style=entry.style, alignment=String(entry.block.get('alignment')||'').toLowerCase()
  const appearance:CSSProperties={...(style?{textTransform:style.caps?'uppercase':'none',fontFamily:fontStack(style.font),
    fontSize:style.size/12+'em',fontWeight:style.bold?'bold':'normal',fontStyle:style.italic?'italic':'normal',textDecoration:style.underline?'underline':undefined}:{}),
    textAlign:alignment==='left'||alignment==='center'||alignment==='right'?alignment:undefined}
  function update(before:string,next:string,positions?:Y.RelativePosition[]) {
    if(readOnly)return
    if(editCardParagraph(entry.block,before,next,revision,positions)){dirty.current=true;setPending(null);setConflict(false)}
    else {setPending(next);setConflict(true)}
  }
  return <div className="sc-paragraph" data-element={entry.type} style={appearance}>
    <p className="sc-script-ink" aria-hidden={!readOnly||undefined}>{runs.map((run,i)=><span key={i} style={{
      fontWeight:run.attributes?.bold?'bold':undefined,fontStyle:run.attributes?.italic?'italic':undefined,
      textDecoration:run.attributes?.underline?'underline':undefined,color:/^#[0-9a-f]{6}$/i.test(String(run.attributes?.revisionColor||''))?String(run.attributes?.revisionColor):undefined,
      backgroundColor:/^#[0-9a-f]{6}$/i.test(String(run.attributes?.highlight||''))?String(run.attributes?.highlight):undefined,
    }}>{run.insert}</span>)}{!value&&'​'}</p>
    {!readOnly&&<textarea className="sc-script-input" data-card-block={entry.id} aria-label={'Edit '+entry.type.toLowerCase()+' in card'} value={pending??value}
      autoCapitalize="off" spellCheck
      onChange={e=>{
        const next=e.target.value,finished=finishedComposition.current;finishedComposition.current=null
        if(!composition.current&&finished===next)return
        if(composition.current||conflict)setPending(next);else update(value,next)
      }}
      onCompositionStart={e=>{if(!conflict){const base=e.currentTarget.value;composition.current={base,positions:Array.from({length:base.length+1},(_,i)=>
        Y.createRelativePositionFromTypeIndex(entry.text,Math.min(i,entry.text.length),i===0?0:-1))}}}}
      onCompositionEnd={e=>{const state=composition.current;composition.current=null;finishedComposition.current=e.currentTarget.value
        if(state)update(state.base,e.currentTarget.value,state.positions)}}
      onBlur={()=>{if(dirty.current&&!composition.current&&!conflict){normalizeElement(entry.block);dirty.current=false}}}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.nativeEvent.isComposing&&!composition.current&&!conflict&&!entry.block.get('dualGroup')&&
        e.currentTarget.selectionStart===value.length&&e.currentTarget.selectionEnd===value.length){e.preventDefault();append(entry)}}}/>}
    {conflict&&<div className="sc-conflict" role="status">This paragraph changed while you typed.
      <button onClick={()=>update(value,pending??value)}>Use my text</button><button onClick={()=>{setPending(null);setConflict(false)}}>Use current text</button></div>}
  </div>
}

function CardScript({scene,doc,readOnly,revision}:{scene:SceneSpan;doc:Y.Doc;readOnly:boolean;revision?:Revision}) {
  const host=useRef<HTMLDivElement>(null)
  const last=scene.rows.at(-1)
  const lastEntry=last&&('entry' in last?last.entry:last.columns[1].at(-1))
  function append(entry:Entry,kind=returnElement(doc,entry.type)) {
    if(readOnly||!blocksOf(doc).toArray().includes(entry.block))return
    const block=makeBlock(kind==='Scene Heading'?'Action':kind)
    doc.transact(()=>insertAfterBlock(doc,entry.block,block),editorOrigin)
    const id=block.get('id')
    requestAnimationFrame(()=>host.current?.querySelector<HTMLTextAreaElement>('[data-card-block="'+CSS.escape(id)+'"]')?.focus())
  }
  const paragraph=(entry:Entry)=><CardParagraph key={entry.id} entry={entry} readOnly={readOnly} revision={revision} append={append}/>
  return <div ref={host} className="sc-pages" tabIndex={readOnly?0:undefined} role="region" aria-label={'Full script of '+sceneLabel(scene).toLowerCase()}>
    {scene.rows.map(row=>'entry' in row?paragraph(row.entry):<div key={row.key} className="sc-dual">{row.columns.map((column,i)=><div key={i}>{column.map(paragraph)}</div>)}</div>)}
    {!readOnly&&lastEntry&&<button type="button" className="sc-add-line" aria-label={'Add action paragraph to '+sceneLabel(scene).toLowerCase()} title="Add action paragraph" onClick={()=>append(lastEntry,'Action')}><Plus size={12}/></button>}
  </div>
}

export type Card={id:string;number:string;heading:string;scene?:SceneSpan;planned?:TreatmentRow;summaryText?:string}
type Props={continuous?:boolean;doc:Y.Doc;activeId?:string;readOnly:boolean;onJump:(id:string)=>void;onOpenDocuments?:(id?:string)=>void;initialTreatmentId?:string;undoManager?:Y.UndoManager|null}
function cardInk(hex:string) {
  const rgb=[1,3,5].map(start=>parseInt(hex.slice(start,start+2),16)/255)
    .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#000000':'#ffffff'
}
const dragType='application/x-cutroom-scene'
function pageSize(available:number,desired:number,gap:number) {
  return Math.max(1,Math.floor((available+gap)/(desired+gap)))
}

export function sceneCardPaint(doc:Y.Doc,card:Card){
  const color=card.planned?fieldText(card.planned,'color'):sceneColor(doc,card.id)
  const assigned=!!color&&/^#[0-9a-f]{6}$/i.test(color)
  return {'data-colored':assigned||undefined,style:{'--scene-color':assigned?color:'#b4c4ad','--card-face':assigned?color:'#fffffd','--card-ink':assigned?cardInk(color):'#27392d'} as CSSProperties}
}

export function CardFieldOptions({doc,departments,view,update,mode,showDepartments}:{doc:Y.Doc;departments:string[];view:Settings;update:(patch:Partial<Settings>)=>void;mode:Mode;showDepartments:boolean}){
  return <>
    {mode!=='Image'&&<><label><input type="checkbox" checked={view.pages} onChange={e=>update({pages:e.target.checked})}/>Page lengths</label>
      <label><input type="checkbox" checked={view.artwork} onChange={e=>update({artwork:e.target.checked})}/>Artwork</label></>}
    {showDepartments&&<fieldset><legend>Departments</legend>{departments.map(category=><label key={category}>
      <input type="checkbox" checked={!view.hiddenDepartments.includes(category)} onChange={e=>update({hiddenDepartments:e.target.checked?view.hiddenDepartments.filter(d=>d!==category):[...view.hiddenDepartments,category]})}/>
      {departmentName(doc,category)}</label>)}</fieldset>}
    {mode==='Info'&&<label><input type="checkbox" checked={view.notes} onChange={e=>update({notes:e.target.checked})}/>Scene notes</label>}
  </>
}

export function sceneCardDepartments(doc:Y.Doc){
  return activeDepartments(doc)
}
type DetailProps={doc:Y.Doc;card:Card;linked:VisualAsset[];departments:string[];readOnly:boolean;inspectAsset:(key:string,id:string)=>void}
export function SceneCardDepartments({doc,card,linked,departments,readOnly,inspectAsset,hidden}:DetailProps&{hidden:string[]}){
  return <>{departments.filter(category=>!hidden.includes(category)).map(category=>{
    const values=linked.filter(a=>a.category===category)
    if(!values.length)return null
    return <div className="sc-detail" key={category} style={{'--dept-color':departmentColor(doc,category)} as CSSProperties}>
      <b>{departmentName(doc,category)}</b><span>{values.map((asset,index)=><span key={asset.key}>{index>0?', ':''}
        <AssetName doc={doc} assetKey={asset.key} name={asset.name} displayLabel={presentationName(asset.name)}
          readOnly={readOnly} onOpen={()=>inspectAsset(asset.key,card.id)}/></span>)}</span>
    </div>
  })}</>
}
type FaceProps=DetailProps&{mode:Mode;view:Settings;revision?:Revision;openCard:(card:Card,event:React.MouseEvent<HTMLButtonElement>)=>void;departmentsBelow?:boolean}
export function SceneCardFace({doc,card,linked,departments,mode,view,readOnly,revision,openCard,inspectAsset,departmentsBelow=false}:FaceProps){
  const reel=useRef(null)
  const [sourceVersion,refreshSources]=useState(0)
  useEffect(()=>{
    if(!process.env.KHP_AUTH||!['SceneFlow','Storyboard'].includes(mode))return
    const refresh=()=>refreshSources(v=>v+1)
    parent.addEventListener('storychange',refresh)
    return ()=>parent.removeEventListener('storychange',refresh)
  },[mode])
  useEffect(()=>{if(mode==='SceneFlow'&&reel.current)parent.qStudio.scene38(reel.current,card.id,card.number)},[mode,card.id,card.number,sourceVersion])
  const info=mode==='Info'
  const heading=card.heading||'Untitled scene',parts=sceneCardHeading(card.heading),sceneTitle=sceneDisplayName(doc,card.id)
  const color=card.planned?fieldText(card.planned,'color'):sceneColor(doc,card.id)
  const characters=departmentRemoved(doc,'Cast')?[]:linked.filter(a=>a.category==='Cast')
  const master=mode==='Storyboard'&&parent.qStudio.storyMaster(card.id)
  const art=card.scene&&(view.artwork||mode==='Image')?sceneArt(doc,card.id):[],cover=mode==='Image'&&card.scene?(sceneCover(doc,card.id)||((frameChoices(doc).get(card.id)||'auto')==='auto'?art[0]:undefined)):undefined
  const summary=card.summaryText!==undefined?<div className="sc-source-description">{card.summaryText}</div>:card.planned?<textarea className="sc-inline-prose sc-treatment-prose" readOnly={readOnly} aria-label={'Text for treatment scene '+card.number}
    placeholder={readOnly?'':'Write this scene…'} value={fieldText(card.planned,'synopsis')} onChange={e=>{if(!readOnly)writeField(card.planned!,'synopsis',e.target.value)}}/>:
    <SceneSummary doc={doc} sceneId={card.id} readOnly={readOnly} card/>
  const noteText=card.planned?fieldText(card.planned,'info'):String(doc.getMap('sceneCardInfo').get(card.id)??'')
  const notes=<textarea className="sc-inline-prose sc-card-info" aria-label={'Info for scene '+(card.number||heading)} placeholder={readOnly?'':'Add scene notes…'}
    readOnly={readOnly} value={noteText}
    onChange={e=>{if(!readOnly)writeField(card.planned||doc.getMap('sceneCardInfo'),card.planned?'info':card.id,e.target.value)}}/>
  return <>
    {mode!=='Image'&&<div className="sc-heading"><h3 title={card.scene||parts.prefix?parts.title:heading}>
      <button className="sc-open" aria-label={'Open scene '+card.number+', '+heading} onDoubleClick={e=>{e.stopPropagation();openCard(card,e)}}>{card.number}.</button>{' '}
      <span className="sc-heading-title">{card.scene?<>{!sceneTitle&&parts.prefix&&parts.prefix+' '}<button type="button" className="sc-heading-link" onDoubleClick={e=>{e.stopPropagation();openCard(card,e)}}>{sceneTitle||parts.location||'UNTITLED SCENE'}</button></>:
        card.planned&&!readOnly?<>{parts.prefix&&<span aria-hidden="true">{parts.title}</span>}<input className={'sc-title-input'+(parts.prefix?' sc-authored-heading':'')} aria-label={'Title for treatment scene '+card.number}
          value={card.heading} placeholder="Untitled scene" onChange={e=>writeField(card.planned!,'title',e.target.value)}/></>:
        parts.prefix?parts.title:card.heading||'Untitled scene'}</span></h3>
      {!readOnly?<details className="sc-palette"><summary className="sc-color" aria-label={'Color for '+heading}/><div>{Object.values(sceneColors).map(tint=><button key={tint} aria-label={'Use '+tint} style={{background:tint}} onClick={e=>{(card.planned||doc.getMap('sceneColors')).set(card.planned?'color':card.id,tint);e.currentTarget.closest('details')!.open=false}}/>)}<label>Custom<input type="color" aria-label="Custom card color" value={color||'#dae6d5'} onChange={e=>(card.planned||doc.getMap('sceneColors')).set(card.planned?'color':card.id,e.target.value)}/></label></div></details>:
        <span className="sc-color" aria-label={'Card color '+(color||'unassigned')}/>}
    </div>}
    {mode==='Beat'&&card.scene&&<p>{sourceSummary(doc,card.scene,{kind:'beat-sheet'}).text}</p>}
    {mode==='SceneFlow'&&<div className={process.env.KHP_AUTH?'sc-linked-cut':undefined} ref={reel} onClick={e=>e.stopPropagation()}/>}
    {mode==='Storyboard'&&<div className="sc-cover">{master?<img src={master} alt="Storyboard" style={{width:'100%',objectFit:'contain'}}/>:'No panel art'}</div>}
    {mode==='Image'&&<div className="sc-cover">
      {/* eslint-disable-next-line @next/next/no-img-element -- The screenplay contains the cover artwork. */}
      {cover?<FramedPhoto doc={doc} image={cover} alt={cover.name} loading="lazy" decoding="async" draggable={false}/>:<ImageIcon role="img" aria-label="No scene artwork" size={24}/>}
    </div>}
    {mode==='Summary'||(mode==='Script'&&card.planned)?summary:mode==='Script'&&card.scene?<CardScript scene={card.scene} doc={doc} readOnly={readOnly} revision={revision}/>:
      (info||mode==='Notes')&&<div className="sc-fields">
        {info&&!departmentsBelow&&<SceneCardDepartments doc={doc} card={card} linked={linked} departments={departments} hidden={view.hiddenDepartments} readOnly={readOnly} inspectAsset={inspectAsset}/>}
        {(view.notes||mode==='Notes')&&(noteText||!readOnly)?notes:null}
      </div>}
    {mode!=='Image'&&card.scene&&(view.pages||art.length>0||(!info&&characters.length>0))&&<footer className="sc-assets">
      {view.pages&&<span className="sc-range" title={pageRange(card.scene)}>{pageLength(card.scene.length)}</span>}
      <CardAssets doc={doc} scene={card.id} number={card.number} images={art} cast={info?[]:characters} onOpenAsset={key=>inspectAsset(key,card.id)}/>
    </footer>}
  </>
}

export function SceneCards({continuous:sideContinuous=false,doc,activeId,readOnly,onJump,initialTreatmentId,onOpenDocuments,undoManager}:Props) {
  const [paper45,setPaper45]=useState('Endless'),continuous=sideContinuous||paper45==='Endless'

  const writer=useContext(WriterContext), tracking=writerSetting(doc,writer),moveHelp=useId()
  const revision=tracking.on?tracking:undefined
  const main=screenplayLayout(doc),openAsset=useOpenAsset()
  const [selectedSource,chooseSource]=useState<string|null>(initialTreatmentId||null)
  const hasBeats=main.scenes.some(s=>beatText(doc,s.id).length>0)
  const treatments=summaryDocuments(doc).filter(d=>d.treatment)
  const source=selectedSource??(hasBeats?beatChoice:treatments[0]?.id||'')
  const documentSource=findSummaryDocument(doc,source)
  const sections=documentSource?summarySections(documentSource):[]
  const cards:Card[]=main.scenes.map((scene,index)=>{
    const matched=matchSummarySection(sections,scene,index+1,main.scenes.length===1)??(documentSource?.treatment?sections[index]:undefined)
    const summaryText=source==='@beat-notes'?sourceSummary(doc,scene,{kind:'beat-notes'}).text:source===projectChoice?undefined:source===beatChoice?sourceSummary(doc,scene,{kind:'beat-sheet'}).text:source===''?sourceSummary(doc,scene,{kind:'script'}).text:matched?.text||''
    return {id:scene.id,number:scene.number||String(index+1),heading:scene.heading,scene,summaryText:selectedSource===null&&!summaryText?(matchSummarySection(treatments[0]?summarySections(treatments[0]):[],scene,index+1,false)?.text||sourceSummary(doc,scene,{kind:'script'}).text):summaryText}
  })
  const external=activeId?main.sceneFor.get(activeId):undefined
  const [picked,pick]=useState<{id:string;external?:string}|null>(null)
  const applicable=!!picked&&picked.external===external
  if(picked&&!applicable)pick(null)
  const active=applicable&&cards.some(c=>c.id===picked.id)?picked.id:external
  function selectCard(id:string){pick(prev=>prev?.id===id&&prev.external===external?prev:{id,external})}
  function inspectAsset(key:string,id:string){selectCard(id);openAsset(key,id)}
  const [arrangement,setArrangement]=useState("Grid")
  const boardMode=arrangement==="Moodboard",storyboard=arrangement==="Storyboard"
  const [view,updateDisplay]=useCardDisplay()
  const [manualPage,setManualPage]=useState<{page:number;active:string|undefined;capacity:number}|null>(null)
  const [drag,setDrag]=useState(''),[over,setOver]=useState(''),[announcement,announce]=useState('')
  const [size,measure]=useState({width:820,height:540})
  const host=useRef<HTMLElement>(null),stage=useRef<HTMLDivElement>(null)
  const touchCancel=useRef<(()=>void)|undefined>(undefined),blocked=useRef(false)
  const hasCards=!!cards.length
  useEffect(()=>{
    if(!continuous||!external||!stage.current)return
    stage.current.querySelector<HTMLElement>('[data-card-id="'+CSS.escape(external)+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[continuous,external,arrangement])
  useEffect(()=>()=>{touchCancel.current?.()},[source,doc,readOnly,boardMode,view])
  useEffect(()=>{
    const el=stage.current
    if(!el||typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(entries=>{
      const rect=entries[0].contentRect
      if(rect.width&&rect.height)measure({width:rect.width,height:rect.height})
    })
    observer.observe(el);return()=>observer.disconnect()
  },[boardMode,hasCards])
  useEffect(()=>{
    const root=host.current
    if(!root)return
    const close=(e:Event)=>root.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(p=>{if(!p.contains(e.target as Node))p.open=false})
    const escape=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape')root.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(p=>{p.open=false;p.querySelector('summary')?.focus()})}
    document.addEventListener('pointerdown',close);document.addEventListener('click',close);root.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('click',close);root.removeEventListener('keydown',escape)}
  },[boardMode])
  function change(patch:Partial<Settings>) {
    updateDisplay(patch);setManualPage(null)
  }
  const mode=view.mode
  const compact=mode==='Compact',info=mode==='Info',gap=9
  const cols=Math.min(Math.max(cards.length,1),view.columns?view.columns:pageSize(size.width,compact?220:270,gap))
  const desired=compact?110:view.mode==='Script'?260:215
  const rows=continuous?pageSize(size.height,desired,gap):paper45.endsWith('landscape')?2:3
  const capacity=continuous?Math.max(1,cards.length):cols*rows,totalPages=Math.max(1,Math.ceil(cards.length/capacity))
  const activeIndex=cards.findIndex(c=>c.id===active)
  const chosen=manualPage?.active===active && manualPage?.capacity===capacity?manualPage.page:Math.floor(Math.max(0,activeIndex)/capacity)
  const page=Math.min(totalPages-1,Math.max(0,chosen)),first=page*capacity
  const selectPage=(n:number)=>setManualPage({page:Math.max(0,Math.min(totalPages-1,n)),active:active||undefined,capacity})
  const inventory=visualInventory(doc)
  const departments=info?sceneCardDepartments(doc):[]
  const dragIndex=cards.findIndex(c=>c.id===drag)
  const endDrag=()=>{setDrag('');setOver('')}
  function move(id:string,targetId:string,focus=false) {
    if(readOnly||!targetId||id===targetId)return
    const order=screenplayLayout(doc).scenes.map(s=>s.id)
    const from=order.indexOf(id),target=order.indexOf(targetId)
    if(from<0||target<0)return
    const moved=moveScene(doc,id,targetId,from<target?'after':'before')
    if(moved){
      selectPage(Math.floor(target/capacity));announce((cards.find(c=>c.id===id)?.heading||'Scene')+' moved to position '+(target+1)+'.')
      if(focus)requestAnimationFrame(()=>[...(stage.current?.querySelectorAll<HTMLElement>('[data-card-id]')||[])].find(el=>el.dataset.cardId===id)?.focus())
    }
  }
  function arrow(e:KeyboardEvent,card:Card,index:number) {
    if(e.target!==e.currentTarget)return
    if(e.key==='Enter'){e.preventDefault();openCard(card);return}
    if(readOnly)return
    const offset=({ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1,Home:-index,End:cards.length-1-index} as Record<string,number>)[e.key]
    if(offset!==undefined){e.preventDefault();e.stopPropagation();const target=cards[index+offset];if(target)move(card.id,target.id,true)}
  }
  function drop(e:DragEvent,index:number) {
    if(readOnly||!e.currentTarget.contains(e.target as Node))return
    if(e.dataTransfer.types.includes('Files')){
      e.preventDefault();void attachFiles(doc,sceneKey(cards[index].id),Array.from(e.dataTransfer.files)).then(({count,failed})=>
        announce([count?count+' image'+(count===1?'':'s')+' attached.':'',failed.length?'Could not read '+failed.join(', '):''].filter(Boolean).join(' ')))
    }else if(drag&&e.dataTransfer.getData(dragType)===drag){e.preventDefault();move(drag,cards[index].id)}
    endDrag()
  }
  function openCard(card:Card) {selectCard(card.id);onJump(card.id)}
  function navigate(id:string){selectCard(id);setManualPage(null);requestAnimationFrame(()=>host.current?.querySelector<HTMLElement>('[data-card-id="'+CSS.escape(id)+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'}))}
  function face(card:Card){return <SceneCardFace doc={doc} card={card} linked={inventory.byScene.get(card.id)||[]} mode={mode} view={view} departments={departments} readOnly={readOnly} revision={revision} openCard={openCard} inspectAsset={inspectAsset}/>}
  return <section className="sc-board" ref={host} aria-label="Scene cards" onKeyDown={e=>{
    if(!undoManager||readOnly||e.nativeEvent.isComposing||!(e.ctrlKey||e.metaKey)||e.altKey||!(e.target as Element).matches('textarea,input[type=text]'))return
    const k=e.key.toLowerCase()
    if(k==='z'||k==='y'){e.preventDefault();e.stopPropagation();if(k==='y'||e.shiftKey)undoManager.redo();else undoManager.undo()}
  }}>
    <div className="sc-toolbar">
      <div className="sc-display-tools">{!sideContinuous&&arrangement==='Grid'&&<><select aria-label="Grid pages" value={paper45} onChange={e=>setPaper45(e.target.value)}>{['Endless','A4 portrait','A4 landscape'].map(x=><option key={x}>{x}</option>)}</select>{!continuous&&<><button onClick={()=>window.print()}>Print page / PDF</button><style>{'@page{size:'+paper45+';margin:10mm}'}</style></>}</>}<select aria-label="Scene card layout" value={arrangement} onChange={e=>setArrangement(e.target.value)}>{['Grid','Storyboard','Moodboard'].map(v=><option key={v} value={v}>{v==='Storyboard'?'Linear':v}</option>)}</select>
      {arrangement==='Grid'&&<select aria-label="Cards across" value={view.columns} onChange={e=>change({layout:'Grid',columns:+e.target.value,rows:0})}><option value="0">Auto fit</option>{[1,2,3,4,5,6,7,8].map(n=><option value={n} key={n}>{n} across</option>)}</select>}
      <select aria-label="Card content" value={mode} onChange={e=>change({mode:e.target.value as Mode})}>{modes.map(v=><option key={v} value={v}>{v==='Image'?'Picture':v==='Info'?'Information':v==='Summary'?'Treatment':v}</option>)}</select>
      {mode==='Summary'&&<select aria-label="Summary source" title="Summary source" value={source} onChange={e=>chooseSource(e.target.value)}><option value="">Script</option><option value="@beat-notes">Beat notes</option>{hasBeats&&<option value={beatChoice}>Beat sheet</option>}{summaryDocuments(doc).map(d=><option key={d.id} value={d.id}>{d.treatment?'Treatment · ':''}{d.title}</option>)}</select>}
      <details className="sc-grid-settings"><summary aria-label="Card display settings" title="Card display settings"><SlidersHorizontal size={15}/></summary><div>
        <CardFieldOptions doc={doc} departments={departments} view={view} update={change} mode={mode} showDepartments={info}/>
        {!readOnly&&cards.length>1&&<form className="sc-order-form" key={source} onSubmit={e=>{
          e.preventDefault()
          const fields=e.currentTarget.elements
          const from=fields.namedItem('scene'),position=fields.namedItem('position')
          if(!from||!('value' in from)||!position||!('value' in position))return
          const target=cards[Number(position.value)]
          if(target)move(String(from.value),target.id,true)
          const details=e.currentTarget.closest('details');if(details)details.open=false
        }}><label>Move card<select name="scene" aria-label="Card to reorder" defaultValue={active||cards[first]?.id}>{cards.map(c=><option key={c.id} value={c.id}>{c.number}. {c.heading||'Untitled scene'}</option>)}</select></label>
          <label>To position<select name="position" aria-label="New card position" defaultValue={first}>{cards.map((c,index)=><option value={index} key={c.id}>{index+1}</option>)}</select></label>
          <button type="submit">Move</button></form>}
      </div></details></div>
      <button type="button" className="sc-doc-button" onClick={()=>onOpenDocuments?.(source===beatChoice?"@screenplay/beat-sheet":documentSource?.id)}><FileText size={13}/>Documents</button>
    </div>
    <SceneFlow doc={doc} active={active} onJump={id=>{navigate(id);if(sideContinuous)onJump(id)}}/>
    <p className="sc-sr" id={moveHelp}>Drag a card or focus it and use the arrow keys to reorder. Home and End move it to the first or last position. Press Enter to open.</p>
    <div role="status" aria-live="polite" className="sc-sr">{announcement}</div>
    {boardMode?<SceneCardBoard doc={doc} readOnly={readOnly} undoManager={undoManager} activeScene={active} inspectScene={onJump} sceneFace={id=>{const card=cards.find(c=>c.id===id);return card?<div className="sc-card sc-floating-face" data-card-id={id} {...sceneCardPaint(doc,card)}>{face(card)}</div>:null}}/>:!cards.length?<div className="sc-empty">Add a scene heading to the screenplay to start.</div>:
    <div ref={stage} data-paper={!continuous&&!storyboard?paper45:undefined} data-continuous={continuous&&!storyboard||undefined} style={{'--card-h':desired+'px'} as CSSProperties} className={"sc-stage"+(storyboard?" sc-storyboard":"")}><div className="sc-grid" data-mode={mode} data-arrangement="Grid"
      style={{'--sc-cols':cols,'--sc-rows':Math.max(1,Math.min(rows,Math.ceil(cards.length/cols)))} as CSSProperties}>
      {(storyboard?cards:cards.slice(first,first+capacity)).map((card,localIndex)=>{
        const i=(storyboard?0:first)+localIndex,heading=card.heading||'Untitled scene',draggable=!readOnly&&(cards.length>1||!!card.scene)
        const paint=sceneCardPaint(doc,card)
        return <article key={card.id} className="sc-card" data-card-id={card.id} tabIndex={0} aria-label={'Scene '+card.number+', '+heading} aria-current={active===card.id?'true':undefined}
          aria-keyshortcuts={draggable?'Enter ArrowLeft ArrowRight ArrowUp ArrowDown Home End':'Enter'} aria-describedby={draggable?moveHelp:undefined}
          data-drag={drag===card.id||undefined} data-drop={drag&&drag!==card.id&&over===card.id?(dragIndex<i?'after':'before'):undefined} {...paint}
          draggable={draggable} onKeyDown={e=>arrow(e,card,i)}
          onFocusCapture={e=>{if(e.currentTarget.contains(e.target))selectCard(card.id)}}
          onClickCapture={e=>{if(e.currentTarget.contains(e.target as Node))selectCard(card.id)}}
          onDoubleClick={e=>{if(card.scene&&e.currentTarget.contains(e.target as Node)&&!cardControl(e.target))openCard(card)}}
          onPointerDownCapture={e=>{if(!e.currentTarget.contains(e.target as Node))return;blocked.current=cardControl(e.target);e.currentTarget.draggable=draggable&&!blocked.current}}
          onTouchStart={e=>{if(!e.currentTarget.contains(e.target as Node))return;e.currentTarget.draggable=false;touchCancel.current?.();if(draggable&&stage.current)touchCancel.current=touchCardDrag({event:e,root:stage.current,id:card.id,start:()=>setDrag(card.id),over:setOver,drop:id=>move(card.id,id),end:endDrag})}}
          onDragStart={e=>{if(!e.currentTarget.contains(e.target as Node))return;if(!draggable||blocked.current||cardControl(e.target)){if(e.target===e.currentTarget)e.preventDefault();return}
            if(card.scene)writeBoardDrag(e.dataTransfer,{key:sceneKey(card.id),sceneId:card.id},doc)
            e.dataTransfer.setData(dragType,card.id);e.dataTransfer.effectAllowed=card.scene?'copyMove':'move';setDrag(card.id)}}
          onDragEnd={endDrag} onDragOver={e=>{if(!readOnly&&e.currentTarget.contains(e.target as Node)&&(drag||e.dataTransfer.types.includes('Files'))){e.preventDefault();e.dataTransfer.dropEffect=drag?'move':'copy';setOver(card.id)}}} onDrop={e=>drop(e,i)}>
          <SceneCardFace doc={doc} card={card} linked={inventory?.byScene.get(card.id)||[]} mode={mode} view={view} departments={departments}
            readOnly={readOnly} revision={revision} openCard={openCard} inspectAsset={inspectAsset}/>
        </article>
      })}
    </div></div>}
    {arrangement==="Grid"&&totalPages>1&&<nav className="sc-pager" aria-label="Card pages"><button aria-label="Previous card page" disabled={!page} onClick={()=>selectPage(page-1)}><ChevronsLeft size={14}/></button><span>{first+1}–{Math.min(first+capacity,cards.length)} of {cards.length}</span>
      <button aria-label="Next card page" disabled={page>=totalPages-1} onClick={()=>selectPage(page+1)}><ChevronsRight size={14}/></button></nav>}
  </section>
}
export function SceneFlow({ doc, active, onJump }: { doc: Y.Doc; active?: string; onJump: (id: string) => void }) {
  const { scenes, sceneFor } = screenplayLayout(doc),positionId=useId()
  const [numbers,showNumbers]=useState(()=>typeof window==="undefined"||localStorage.getItem("cutroom.navigatorNumbers")!=="off")
  const [tip,setTip]=useState<{text:string;x:number;y:number}|null>(null)
  const activeId = (active && sceneFor.get(active)) || scenes[0]?.id
  if (!scenes.length) return null
  const weight = scenes.reduce((sum, s) => sum + s.length, 0)
  const current = scenes.find(s => s.id === activeId) || scenes[0]
  return <nav className="scene-flow" aria-label="Scene navigator">
    <div className="sf-viewport">
      <div className="sf-track">
        {scenes.map((scene, index) => {
          const name = scene.heading || 'Untitled scene', range = pageRange(scene), color = sceneColor(doc, scene.id)
          const hint=(el:HTMLElement)=>{const r=el.getBoundingClientRect();setTip({text:[scene.number,name,range,pageLength(scene.length)].filter(Boolean).join(' · '),x:Math.max(7,Math.min(window.innerWidth-210,r.left)),y:r.bottom+4})}
          return <button type="button" key={scene.id}
            onMouseEnter={e=>hint(e.currentTarget)} onMouseLeave={()=>setTip(null)} onFocus={e=>hint(e.currentTarget)} onBlur={()=>setTip(null)} aria-current={scene.id === activeId} aria-label={(scene.number ? sceneLabel(scene) + ', ' : '') + name + ', ' + range}
            style={{ '--scene-color': color || '#aab6a1', flexGrow: .88 * scene.length / (weight || 1) + .12 / scenes.length } as CSSProperties} onClick={() => onJump(scene.id)}
            onKeyDown={e => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
              e.preventDefault()
              const next = e.key === 'Home' ? 0 : e.key === 'End' ? scenes.length - 1 : index + (e.key === 'ArrowLeft' ? -1 : 1)
              const target = e.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined
              if (target) { target.focus(); onJump(scenes[next].id) }
            }}><span><b>{numbers?(scene.number||index+1):null}</b></span></button>
        })}
      </div>
    </div>
    {tip&&<div className="sf-hint" role="tooltip" style={{left:tip.x,top:tip.y}}>{tip.text}</div>}
    <button type="button" aria-label="Show navigator numbers" title="Show navigator numbers" aria-pressed={numbers} onClick={()=>{showNumbers(!numbers);localStorage.setItem("cutroom.navigatorNumbers",numbers?"off":"on")}}>#</button>
  </nav>
}
