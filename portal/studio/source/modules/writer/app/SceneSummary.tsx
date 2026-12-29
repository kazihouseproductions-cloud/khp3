'use client'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {BookOpen,Check,Pencil,RefreshCw,Sparkles,WandSparkles,X} from 'lucide-react'
import {screenplayLayout,type SceneSpan} from './sceneLayout'
import {chooseSummarySource,followSummarySource,inheritsSummarySource,editedSource,savedSummary,sceneMaterial,sceneSummaryBinding,sceneSynopsis,synopsisLabel,writeSceneSynopsis,type Synopsis} from './sceneSynopsis'
import {generateSynopsis,type Generation} from './generateSynopsis'
import {findSummaryDocument,matchSummarySection,summarySections} from './summaryDocuments'
import {SummarySourceOptions,projectChoice,sourceFromValue,sourceValue} from './SummarySourceOptions'
import './sceneCards.css'
import './sceneSummary.css'

export {sceneSynopsis} from './sceneSynopsis'
export const scriptExtract=(scene:SceneSpan)=>sceneMaterial(scene).extract
export const generateSceneDraft=async(scene:SceneSpan)=>(await generateSynopsis(scene)).draft

type Proposal={original:Synopsis;script:string;result:Generation;text:string;busy:boolean}
type PreviewProps={proposal:Proposal;changed:boolean;readOnly:boolean;edit:(value:string)=>void;generate:(download?:Generation['download'])=>void;use:()=>void;close:()=>void}
function DraftPreview({proposal,changed,readOnly,edit,generate,use,close}:PreviewProps) {
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const box=dialog.current
    if(box&&!box.open){if(box.showModal)box.showModal();else box.setAttribute('open','')}
    return()=>box?.close?.()
  },[])
  const {result}=proposal
  return <dialog className="sc-summary-dialog" ref={dialog} aria-label="Generated summary draft" onCancel={close}
    onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}}>
    <header><h3>{synopsisLabel(result.draft.text===proposal.text?result.draft.source:editedSource(result.draft.source))||'Summary draft'}</h3><button type="button" onClick={close} aria-label="Close summary draft"><X size={16}/></button></header>
    <textarea className="sc-draft-preview" aria-label="Summary draft" value={proposal.text} readOnly={readOnly} onChange={e=>edit(e.target.value)}/>
    <small role="status">{result.message}</small>
    {result.download&&!proposal.busy&&!changed&&<button type="button" onClick={()=>generate(result.download)}>Download on-device AI model</button>}
    {changed&&<small role="status">The summary or scene changed while this draft was open. <button type="button" onClick={()=>generate()}>Generate again</button></small>}
    <footer><button type="button" onClick={close}>{readOnly?'Close':'Keep current text'}</button>
      {!readOnly&&<button type="button" disabled={changed||!proposal.text.trim()} onClick={use}>Use draft</button>}</footer>
  </dialog>
}
type SummaryProps={doc:Y.Doc;sceneId:string;readOnly:boolean;card?:boolean;compact?:boolean}
export function SceneSummary(props:SummaryProps) {
  return <InlineSceneSummary key={props.doc.guid+props.sceneId} {...props}/>
}
function InlineSceneSummary({doc,sceneId,readOnly,card=false,compact=false}:SummaryProps) {
  const [proposal,setProposal]=useState<Proposal|null>(null)
  const pending=useRef<AbortController|null>(null)
  useEffect(()=>()=>{pending.current?.abort()},[])
  const [editing,setEditing]=useState<{initial:string;text:string}|null>(null),[notice,setNotice]=useState('')
  const [point,setPoint]=useState<{top:number;left:number;width:number}|null>(null)
  const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null)
  const abortEdit=useRef(false),noticeTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const opened=!!point
  function message(value:string){
    setNotice(value);clearTimeout(noticeTimer.current)
    noticeTimer.current=setTimeout(()=>setNotice(''),2300)
  }
  useEffect(()=>()=>clearTimeout(noticeTimer.current),[])
  useLayoutEffect(()=>{if(opened)menu.current?.querySelector<HTMLElement>('select')?.focus({preventScroll:true})},[opened])
  useEffect(()=>{
    if(!opened)return
    const outside=(e:Event)=>{if(!menu.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))setPoint(null)}
    const resize=()=>setPoint(null)
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true)
    document.addEventListener('scroll',outside,true);window.addEventListener('resize',resize)
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true)
      document.removeEventListener('scroll',outside,true);window.removeEventListener('resize',resize)}
  },[opened])
  const editingNow=!!editing
  useLayoutEffect(()=>{if(editingNow){input.current?.focus({preventScroll:true});const len=input.current?.value.length??0;input.current?.setSelectionRange?.(len,len)}},[editingNow])
  const scenes=screenplayLayout(doc).scenes
  const scene=scenes.find(s=>s.id===sceneId)
  if(!scene)return null
  const current=sceneSynopsis(doc,scene),source=synopsisLabel(current.source)
  const changed=!!proposal&&(proposal.original.text!==current.text||proposal.original.source!==current.source||proposal.script!==sceneMaterial(scene).input)
  const label=scene.number?'scene '+scene.number:scene.heading||'scene'
  const ai=current.source==='Browser AI'||current.source==='Edited AI draft'
  function cancel(){pending.current?.abort();pending.current=null}
  function close(){cancel();setProposal(null)}
  function generate(download?:Generation['download']) {
    if(!scene)return
    cancel()
    const controller=new AbortController()
    pending.current=controller
    const material=sceneMaterial(scene)
    const draft:Synopsis={source:'Automatic synopsis',text:material.automatic}
    setProposal({original:current,script:material.input,result:{draft,message:'Checking on-device AI…'},text:draft.text,busy:true})
    void generateSynopsis(scene,{signal:controller.signal,download,status:message=>{
      if(!controller.signal.aborted)setProposal(p=>p?{...p,result:{...p.result,message}}:p)
    }}).then(result=>{
      if(!controller.signal.aborted)setProposal(p=>p?{...p,result,text:result.draft.text,busy:false}:p)
    },()=>{
      if(!controller.signal.aborted)setProposal(p=>p?{...p,result:{draft,message:'The automatic summary is ready.'},busy:false}:p)
    })
  }
  function editDraft(text:string) {
    if(readOnly)return
    cancel()
    setProposal(p=>p?{...p,text,busy:false,result:{...p.result,download:undefined,message:'Edited draft.'}}:p)
  }
  function useDraft() {
    if(readOnly||!proposal?.text.trim())return
    const latest=screenplayLayout(doc).scenes.find(s=>s.id===sceneId)
    if(!latest||sceneMaterial(latest).input!==proposal.script)return
    const stored=sceneSynopsis(doc,latest)
    if(stored.text!==proposal.original.text||stored.source!==proposal.original.source)return
    writeSceneSynopsis(doc,sceneId,proposal.text,proposal.result.draft)
    close()
  }
  const binding=sceneSummaryBinding(doc,sceneId)
  const sourceDoc=binding.source.kind==='document'?findSummaryDocument(doc,binding.source.documentId):undefined
  const sections=sourceDoc?summarySections(sourceDoc):[]
  const sourceId=sourceValue(binding.source)
  const selection=inheritsSummarySource(doc,sceneId)?projectChoice:sourceId
  const selectedSection=binding.source.kind==='document'?binding.source.sectionId:''
  const canRefresh=binding.source.kind!=='document'||sections.some(section=>section.id===selectedSection)
  function toggleSource(){
    if(point){setPoint(null);return}
    const anchor=trigger.current?.getBoundingClientRect()
    if(!anchor)return
    const width=Math.min(300,window.innerWidth-16)
    const below=window.innerHeight-anchor.bottom
    setPoint({width,left:Math.max(8,Math.min(anchor.left,window.innerWidth-width-8)),top:below>=230?anchor.bottom+5:Math.max(8,anchor.top-213)})
  }
  function finish(){
    if(!editing||abortEdit.current||readOnly)return
    if(editing.text!==editing.initial){
      const latest=screenplayLayout(doc).scenes.find(s=>s.id===sceneId)
      if(!latest||sceneSynopsis(doc,latest).text!==editing.initial){message('The summary changed. Reopen it to edit the latest text.');setEditing(null);return}
      writeSceneSynopsis(doc,sceneId,editing.text)
    }
    setEditing(null)
  }
  function startEdit(){
    if(readOnly)return
    setPoint(null);abortEdit.current=false;setEditing({initial:current.text,text:current.text})
  }
  const words=current.text.match(/^([\s\S]*?)(\S+\s*)$/u)
  return <div className={'sc-summary shared-summary'+(compact?' summary-cell':'')+(card?' summary-card':'')} onKeyDown={e=>{
    if((e.target as HTMLElement).closest('button,select,textarea'))e.stopPropagation()
  }}>
    {editing&&!readOnly?<textarea ref={input} className="summary-writing" aria-label={'Summary for '+label} rows={Math.max(2,Math.min(6,Math.ceil(editing.text.length/50)))} value={editing.text}
      onChange={e=>setEditing({...editing,text:e.target.value})} onBlur={finish} onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();abortEdit.current=true;setEditing(null)}
        else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.blur()}
      }} spellCheck/>:
    <div className="summary-reading" onDoubleClick={startEdit}>
      <span className="summary-words" onClick={card?startEdit:undefined}>{words?.[1]}</span><span className="summary-ending"><span onClick={card?startEdit:undefined}>{words?.[2]}</span>{!readOnly&&<button type="button" className="summary-icon" aria-label={'Edit summary for '+label} title="Edit summary" onClick={e=>{e.stopPropagation();startEdit()}}><Pencil size={12}/></button>}</span>{!readOnly&&<>
        <button type="button" className="summary-icon" aria-label={'Update summary for '+label} title={binding.follow?'Update from source':'Use the latest text from the source'} disabled={!canRefresh}
          onClick={e=>{e.stopPropagation();if(!binding.follow)followSummarySource(doc,sceneId,true);message('Updated from '+(sourceDoc?.title||(binding.source.kind==='beat-notes'?'beat notes':binding.source.kind==='beat-sheet'?'beat sheet':'script')))}}>{notice.startsWith('Updated')?<Check size={13}/>:<RefreshCw size={12}/>}</button>
        <button type="button" className="summary-icon" ref={trigger} aria-expanded={opened} title="Summary source" aria-label={'Summary source for '+label}
          onClick={e=>{e.stopPropagation();toggleSource()}}><BookOpen size={13}/></button></>}{ai&&<small className="summary-ai" title={source}><Sparkles size={10}/> AI</small>}
    </div>}
    {readOnly&&!card&&!compact&&binding.source.kind==='script'&&<div>
      <button type="button" className="summary-icon" title="Preview a summary draft" aria-label={'Preview summary draft for '+label} onClick={()=>generate()}><WandSparkles size={13}/></button>
    </div>}
    <span className="sc-sr" role="status">{notice}</span>
    {point&&!readOnly&&createPortal(<div ref={menu} role="group" aria-label="Summary source" className="summary-source-menu" style={point}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();setPoint(null);trigger.current?.focus({preventScroll:true})}}}>
      <label>Summary source<select aria-label="Summary source" value={selection} onChange={e=>{
        const id=e.target.value
        if(id===projectChoice){chooseSummarySource(doc,sceneId,{kind:'project'});return}
        const source=sourceFromValue(id)
        if(source.kind!=='document'){chooseSummarySource(doc,sceneId,source);return}
        const document=findSummaryDocument(doc,source.documentId)
        if(document){
          const matched=matchSummarySection(summarySections(document),scene,scenes.indexOf(scene)+1)
          chooseSummarySource(doc,sceneId,{...source,sectionId:matched?.id??''})
        }
      }}><SummarySourceOptions doc={doc} selected={selection} projectOption/></select></label>
      {sourceDoc&&<label>Section<select aria-label="BG document section" value={selectedSection} onChange={e=>chooseSummarySource(doc,sceneId,{kind:'document',documentId:sourceId,sectionId:e.target.value})}>
        <option value="">Choose a section…</option>{sections.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}{selectedSection&&!sections.some(s=>s.id===selectedSection)&&<option value={selectedSection}>Removed section</option>}</select></label>}
      {binding.follow&&savedSummary(doc,sceneId)&&<button onClick={()=>{followSummarySource(doc,sceneId,false);setPoint(null)}}>Restore edited summary</button>}
      {binding.source.kind==='script'&&<button type="button" onClick={()=>{setPoint(null);generate()}}><WandSparkles size={13}/>Generate draft…</button>}
    </div>,document.body)}
    {proposal&&<DraftPreview proposal={proposal} changed={changed} readOnly={readOnly} generate={generate} edit={editDraft} use={useDraft} close={close}/>}
  </div>
}
