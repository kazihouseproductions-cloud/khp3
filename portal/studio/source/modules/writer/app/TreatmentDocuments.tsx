import {Overall60} from './ToolsPanel'
import {Picture59} from './Picture59'
'use client'
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { Table2,Presentation,ArrowDown, ArrowUp, Check, FileText, Layers, Link2, ListOrdered, MoreHorizontal, Plus, SlidersHorizontal, Trash2, Upload, X } from 'lucide-react'
import { editorOrigin } from './model'
import { addReference, addTreatment, addTreatmentScene, documentTemplatesOf, saveDocumentTemplate, useDocumentTemplate, fieldText, moveTreatmentRow, orderedTreatmentRows, referencesOf, treatmentScenes, treatmentsOf, treatmentTemplates, writeField, type TreatmentRow } from './treatments'
import { DocumentEditor, DocumentToolbar, selectedOffsets, type FormatTarget } from './DocumentEditor'
import { importReference } from './documentImport'
import { addReferenceLinks, referenceAddress } from './documentLinks'
import { DocumentPDF, importPDFReference, isReferencePDF } from './documentPDF'
import {ReferenceActions} from './DocumentReferenceAssets'
import {anchoredSelection,documentBoardKey,materializeClip,type ClipSelection} from './documentReferenceClips'
import {writeBoardDrag} from './projectBoardDrag'
import {StructuredDocument} from './StructuredDocument'
import {ShootingTakesLog,shootingTakesDocument} from './ShootingTakesLog'
import {BeatSheetDocument} from './BeatSheetDocument'
import {beatSheetDocumentId} from './beatSheet'
import {projectSummarySource,setProjectSummarySource} from './sceneSynopsis'
import {SummarySourceOptions,sourceFromValue,sourceValue} from './SummarySourceOptions'
import './sceneCards.css'
import './documents.css'

type Props={doc:Y.Doc;readOnly:boolean;initialTreatmentId?:string;onDocumentChange?:(id:string)=>void;initialSceneId?:string;onCards?:(id:string)=>void;undoManager?:Y.UndoManager|null}
function Title({row,label,readOnly,placeholder}:{row:TreatmentRow;label:string;readOnly:boolean;placeholder:string}) {
  return <input value={fieldText(row,'title')} readOnly={readOnly} placeholder={placeholder} aria-label={label}
    onChange={e=>{if(!readOnly)writeField(row,'title',e.target.value)}}/>
}
function ListRename({row,finish}:{row:TreatmentRow;finish:()=>void}){
  const [value,setValue]=useState(fieldText(row,'title')),field=useRef<HTMLInputElement>(null),done=useRef(false)
  useLayoutEffect(()=>{field.current?.focus();field.current?.select()},[])
  function end(save:boolean){
    if(done.current)return
    done.current=true
    if(save&&value.trim())writeField(row,'title',value.trim())
    finish()
  }
  return <input ref={field} className="td-rename" aria-label="Rename document" value={value} onChange={e=>setValue(e.target.value)}
    onBlur={()=>end(true)} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();end(e.key==='Enter')}}}/>
}
function LinkedReference({row}:{row:TreatmentRow}) {
  const [preview,showPreview]=useState(false)
  const link=referenceAddress(fieldText(row,'url'))
  if(!link)return <p role="alert">The link is unavailable.</p>
  return <div className="td-linked">
    <div className="td-address-bar"><span title={link.address}>{link.address}</span>
      <a href={link.address} target="_blank" rel="noopener noreferrer">Open original ↗</a>
    </div>
    {!link.embed&&link.address.startsWith('https://')&&<button type="button" aria-expanded={preview} onClick={()=>showPreview(!preview)}>{preview?'Close website preview':'Preview website'}</button>}
    {preview&&!link.embed&&<iframe title={fieldText(row,'title')+' · website preview'} src={link.address} sandbox="allow-scripts" referrerPolicy="no-referrer"/>}
    {link.embed&&<iframe title={fieldText(row,'title')||link.name} src={link.embed} sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="no-referrer"/>}
  </div>
}
type EntryForm={kind:'template';source:string}|{kind:'links'}
export function TreatmentDocuments({doc,readOnly,initialTreatmentId,initialSceneId,onCards,undoManager,onDocumentChange}:Props) {
  const [shots62,show62]=useState(false),[pic62,picture]=useState(null)
  const store=treatmentsOf(doc), references=referencesOf(doc), templates=documentTemplatesOf(doc)
  const documents=orderedTreatmentRows(store), attachments=orderedTreatmentRows(references)
  const [selected,select]=useState(initialTreatmentId||''),[menu,setMenu]=useState(''),[removing,confirm]=useState('')
  const [focusScene,setFocusScene]=useState(initialSceneId||''),[focusTitle,setFocusTitle]=useState(''),[error,setError]=useState(''),[importing,busy]=useState(false)
  const [renaming,setRenaming]=useState('')
  const revealLink=useRef(''),linkTrigger=useRef<HTMLButtonElement>(null)
  const [form,setForm]=useState<EntryForm|null>(null),[formName,setFormName]=useState(''),[addresses,setAddresses]=useState('')
  const [wide,setWide]=useState(false),[relaxed,setRelaxed]=useState(false)
  const [,refresh]=useReducer((v:number)=>v+1,0),host=useRef<HTMLElement>(null),fileInput=useRef<HTMLInputElement>(null)
  const formatting=useRef<FormatTarget|null>(null), importGuard=useRef({doc,readOnly})
  importGuard.current={doc,readOnly}
  useEffect(()=>{const update=()=>refresh();doc.on('update',update);return ()=>{doc.off('update',update)}},[doc])
  useLayoutEffect(()=>{importGuard.current={doc,readOnly};return ()=>{importGuard.current={doc,readOnly:true}}},[doc,readOnly])
  useEffect(()=>{
    if(!menu)return
    function outside(e:PointerEvent){if(!(e.target as Element|null)?.closest('[data-document-menu]')){setMenu('');confirm('')}}
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu('');confirm('');host.current?.querySelector<HTMLElement>('[data-menu-button="'+CSS.escape(menu)+'"]')?.focus()}}
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',key)
    return ()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key)}
  },[menu])
  useLayoutEffect(()=>{
    const field=focusScene?host.current?.querySelector<HTMLInputElement>('[data-treatment-scene="'+CSS.escape(focusScene)+'"] input'):undefined
    if(field){field.focus();field.scrollIntoView?.({block:'nearest'});setFocusScene('')}
  },[focusScene])
  useLayoutEffect(()=>{
    if(!focusTitle)return
    const field=host.current?.querySelector<HTMLInputElement>('.td-doc-title input')
    if(field){field.focus();field.select();setFocusTitle('')}
  },[focusTitle])
  const currentId=selected===shootingTakesDocument||selected===beatSheetDocumentId||store.has(selected)||references.has(selected)?selected:documents[0]?.[0]||attachments[0]?.[0]||beatSheetDocumentId
  const viewingBeats=currentId===beatSheetDocumentId
  const defaultSource=sourceValue(projectSummarySource(doc))
  const isReference=references.has(currentId), collection=isReference?references:store
  const current=collection.get(currentId), kind=isReference?current?.get('kind'):undefined
  const viewingAttachment=kind==='sheet'||kind==='slides'||kind==='pdf'||kind==='google'||kind==='link'
  const scenes=current&&!isReference?orderedTreatmentRows(treatmentScenes(current)):[]
  const [referenceRange,selectRange]=useState<ClipSelection|null>(null)
  const selection=referenceRange?.sourceId===currentId?referenceRange:{sourceId:currentId}
  useEffect(()=>{
    if(readOnly||!current||viewingAttachment)return
    const capture=()=>{
      const sel=window.getSelection()
      const node=sel?.anchorNode
      if(!node||sel?.isCollapsed)return
      const elem=node instanceof Element?node:node.parentElement
      const field=elem?.closest<HTMLElement>('[data-reference-field]')
      if(!field||!host.current?.contains(field))return
      const pos=selectedOffsets(field)
      if(!pos||pos.end<=pos.start)return
      const section=field.closest<HTMLElement>('[data-treatment-scene]')?.dataset.treatmentScene
      selectRange(anchoredSelection(doc,{sourceId:currentId,section,field:field.dataset.referenceField,start:pos.start,end:pos.end,quote:sel.toString().slice(0,10000)}))
    }
    document.addEventListener('selectionchange',capture);return ()=>document.removeEventListener('selectionchange',capture)
  },[current,currentId,viewingAttachment,readOnly])
  function choose(id:string){show62(false);selectRange(null);select(id);onDocumentChange?.(id);setForm(null);setMenu('');confirm('');setError('')}
  function structured(kind:'sheet'|'slides'){if(readOnly)return;const id=addReference(doc,kind==='sheet'?'Untitled sheet':'Untitled slides');references.get(id)!.set('kind',kind);choose(id);setFocusTitle(id)}
  function create(template?:string){
    if(readOnly)return
    const title=template&&store.has(template)?(fieldText(store.get(template)!,'title')||'Treatment')+' copy':template==='Blank treatment'?'':template||''
    const id=template?addTreatment(doc,title,template):addReference(doc,'Untitled document')
    choose(id);setFocusTitle(id)
  }
  useEffect(()=>{
   const mode=process.env.KHP_AUTH ? parent.qStudio.mode : new URLSearchParams(parent.location.search).get('mode')
   if(!mode||!['word','sheets','slides'].includes(mode))return
   const key=doc.getMap<string>('starter42')
   const kind=mode==='sheets'?'sheet':mode==='slides'?'slides':'word'
   // Older documents had a single starter. Reuse it only for its own type.
   for(const id of [key.get(mode),key.get('ref')]){
     const ref=id&&references.get(id)
     if(ref&&(ref.get('kind')||'word')===kind){choose(id);return}
   }
   if(readOnly)return
   const suffix=mode==='sheets'?'Sheets':mode==='slides'?'Slides':'Word'
   const id=addReference(doc,parent.qStudio.title+' · '+suffix)
   if(kind!=='word')references.get(id)!.set('kind',kind)
   key.set(mode,id);choose(id)
  },[doc])
  function showForm(next:EntryForm){
    setError('');setMenu('');setForm(next);setAddresses('')
    const source=next.kind==='template'?(store.get(next.source)||references.get(next.source)):undefined
    setFormName(source?fieldText(source,'title'):'')
  }
  function submitForm(){
    if(readOnly||!form)return
    try{
      if(form.kind==='template'){
        if(!saveDocumentTemplate(doc,form.source,formName))throw Error('Enter a name for the template.')
        setForm(null);setMenu('new');setError('')
      }else{const ids=addReferenceLinks(doc,addresses,formName);revealLink.current=ids[0];choose(ids[0])}
    }catch(e){setError(e instanceof Error?e.message:'Check the entry and try again.')}
  }
  function remove(id:string){
    if(readOnly)return
    const owning=store.has(id)?store:references.has(id)?references:undefined
    doc.transact(()=>{if(owning)owning.delete(id);else if(current&&!isReference)treatmentScenes(current).delete(id)},editorOrigin)
    confirm('');setMenu('')
  }
  async function importFile(file?:File){
    if(!file||readOnly)return
    busy(true);setError('')
    try {
      const writable=()=>importGuard.current.doc===doc&&!importGuard.current.readOnly
      if(isReferencePDF(file)){
        const id=await importPDFReference(doc,file,writable)
        if(writable())choose(id)
        return
      }
      const content=await importReference(file)
      if(importGuard.current.doc!==doc || importGuard.current.readOnly)return
      choose(addReference(doc,file.name.replace(/\.[^.]+$/,'')||file.name,content))
    }catch(e){setError(e instanceof Error?e.message:'The document could not be imported.')}
    finally{busy(false);if(fileInput.current)fileInput.current.value=''}
  }
  function toggle(name:string){setForm(null);confirm('');setMenu(menu===name?'':name)}
  const removeAction=(id:string,label:string)=>removing===id?
    <div className="td-confirm" role="group" aria-label={'Confirm removal of '+label}><span>Remove {label}?</span><div><button onClick={()=>remove(id)}>Remove</button><button onClick={()=>confirm('')}>Cancel</button></div></div>:
    <button className="td-remove" aria-label={'Remove '+label} onClick={()=>confirm(id)}><Trash2 size={14}/>Remove {label}</button>
  function listRows(rows:[string,TreatmentRow][],ref:boolean){
    const owning=ref?references:store,allRows=ref?attachments:documents
    return rows.map(([id,row])=>{
      const name=fieldText(row,'title')||(ref?'Untitled document':'Untitled treatment')
      const key='row-'+id,index=rows.findIndex(([other])=>id===other)
      const moveInList=(target:number)=>{const other=rows[target]?.[0];if(other)moveTreatmentRow(doc,owning,id,allRows.findIndex(([entry])=>entry===other));setMenu('')}
      const Icon=['google','link'].includes(String(row.get('kind')))?Link2:ref?FileText:Layers
      return <div key={id} data-document-id={id} className="td-list-item" data-current={id===currentId}>
        <div className="td-list-line" draggable={!readOnly&&renaming!==id} onDragStart={e=>{if(!readOnly){const imageId=materializeClip(doc,{sourceId:id});if(imageId)writeBoardDrag(e.dataTransfer,{key:documentBoardKey,imageId},doc)}}}>{renaming===id&&!readOnly?<ListRename row={row} finish={()=>setRenaming('')}/>:<button className="td-doc-link" aria-current={id===currentId?'page':undefined} title={name}
          onClick={()=>choose(id)} onDoubleClick={()=>{if(!readOnly)setRenaming(id)}} onKeyDown={e=>{if(e.key==='F2'&&!readOnly){e.preventDefault();setRenaming(id)}}}><Icon size={15}/><span>{name}</span></button>}
          {(!readOnly||(!ref&&onCards))&&<button className="td-icon td-row-options" data-document-menu data-menu-button={key} aria-expanded={menu===key}
            aria-label={'Options for '+name} onClick={()=>toggle(key)}><MoreHorizontal size={16}/></button>}</div>
        {menu===key&&<div className="td-menu td-list-menu" data-document-menu role="group" aria-label={'Options for '+name}>
          {!ref&&onCards&&<button onClick={()=>{setMenu('');onCards(id)}}>View scene cards</button>}
          {!readOnly&&<><button onClick={()=>{setMenu('');setRenaming(id)}}>Rename</button>{!row.get('kind')&&<button onClick={()=>showForm({kind:'template',source:id})}>Save as template…</button>}
            {rows.length>1&&<><button disabled={!index} onClick={()=>moveInList(index-1)}>Move earlier in list</button>
              <button disabled={index===rows.length-1} onClick={()=>moveInList(index+1)}>Move later in list</button></>}
            {removeAction(id,ref&&['link','google'].includes(String(row.get('kind')))?'link':'document')}</>}
        </div>}
      </div>
    })
  }
  const isLink=([,row]:[string,TreatmentRow])=>row.get('kind')==='link'||row.get('kind')==='google'
  const links=attachments.filter(isLink)
  useLayoutEffect(()=>{
    if(!revealLink.current)return
    const item=host.current?.querySelector<HTMLElement>('.td-link-list [data-document-id="'+CSS.escape(revealLink.current)+'"] .td-doc-link')
    if(!item)return
    revealLink.current=''
    item.scrollIntoView?.({block:'nearest',inline:'nearest'})
    item.focus({preventScroll:true})
  },[currentId,form])
  function cancelForm(){
    if(form?.kind==='links')linkTrigger.current?.focus({preventScroll:true})
    setForm(null);setError('')
  }
  const entryForm=form&&!readOnly?<form className="td-entry-form" onSubmit={e=>{e.preventDefault();submitForm()}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();cancelForm()}}}>
        <h3>{form.kind==='links'?'Add links':'Save as template'}</h3>
        {form.kind==='links'&&<label>Web addresses<textarea autoFocus rows={3} required value={addresses} onChange={e=>setAddresses(e.target.value)} placeholder="One link per line"/></label>}
        <label>{form.kind==='links'?'Title (optional)':'Template name'}<input autoFocus={form.kind==='template'} required={form.kind==='template'} value={formName} onChange={e=>setFormName(e.target.value)}/></label>
        <div><button type="submit">{form.kind==='links'?'Add links':'Save template'}</button><button type="button" onClick={cancelForm}>Cancel</button></div>
      </form>:null
  return <section className="treatments td-workspace" aria-label="Document workspace" ref={host} onKeyDown={e=>{
    if(readOnly||!undoManager||e.nativeEvent.isComposing||!(e.ctrlKey||e.metaKey)||e.altKey||!(e.target as HTMLElement).closest('[contenteditable=true],.td-paper input,.td-beat-input textarea'))return
    const key=e.key.toLowerCase()
    if(key==='z'||key==='y'){e.preventDefault();e.stopPropagation();if(key==='y'||e.shiftKey)undoManager.redo();else undoManager.undo()}
  }}>
    <aside className="td-sidebar">
      <section className="td-library-section" aria-label="Documents">
      <div className="td-list-head"><h2>Resources</h2>
        {!readOnly&&<div className="td-list-actions">
          <div className="td-menu-wrap" data-document-menu>
            <button type="button" className="td-icon" title="New document" aria-label="New document" aria-expanded={menu==='new'} data-menu-button="new" onClick={()=>toggle('new')}><Plus size={16}/></button>
            {menu==='new'&&<div className="td-menu td-create-menu" role="group" aria-label="New document">
              <button onClick={()=>create()}><FileText size={15}/>Blank Word</button><button onClick={()=>structured('sheet')}><Table2 size={15}/>Sheet</button><button onClick={()=>structured('slides')}><Presentation size={15}/>Slides</button>
              <button onClick={()=>showForm({kind:'links'})}><Link2 size={15}/>Add links…</button>
              <div className="td-menu-rule"/>
              {treatmentTemplates.map(v=><button key={v} onClick={()=>create(v)}><Layers size={14}/>{v}</button>)}
              {templates.size>0&&<><div className="td-menu-rule"/><small>Saved templates</small>
                {orderedTreatmentRows(templates).map(([id,row])=><button key={id} onClick={()=>{const created=useDocumentTemplate(doc,id);if(created){choose(created);setFocusTitle(created)}}}>
                  {fieldText(row,'title')}</button>)}</>}
              {current&&!viewingAttachment&&<><div className="td-menu-rule"/><button onClick={()=>showForm({kind:'template',source:currentId})}>Save current as template…</button></>}
            </div>}
          </div>
          <button type="button" className="td-icon" title="Import reference" aria-label="Import reference" disabled={importing} onClick={()=>fileInput.current?.click()}><Upload size={15}/></button>
          <input hidden type="file" ref={fileInput} aria-label="Import reference document" accept=".pdf,application/pdf,.docx,.html,.htm,.txt,.md" onChange={e=>void importFile(e.target.files?.[0])}/>
        </div>}
      </div>
      {form?.kind==='template'&&entryForm}
      <nav className="td-doc-list" aria-label="Document list">
        <button type="button" aria-pressed={shots62} onClick={()=>show62(!shots62)}>Shot list</button>
        <details><summary>Picture breakdowns</summary>
        {Array.from(doc.getMap('picture59').entries()).map(([key,v])=><button key={key} type="button" onClick={()=>picture({id:key,name:v.title62||v.parentTask?.name,src:v.src,owner:v.owner})}>{v.title62||v.parentTask?.name||'Picture breakdown'}</button>)}
        {!readOnly&&<button type="button" onClick={()=>picture({})}>＋ New breakdown</button>}</details>
        {pic62&&<Picture59 doc={doc} image={pic62.id?pic62:null} owner={pic62.owner||''} readOnly={readOnly} close={()=>picture(null)}/>}
        {(parent.qStudio.resources42||[]).map((r,i)=><a key={i} style={{display:'block',padding:'7px 10px',color:'#28695d',overflowWrap:'anywhere'}} target="_blank" rel="noopener" href={r.url}>{r.name} ↗</a>)}
        <div className="td-list-item" data-current={currentId===shootingTakesDocument}><div className="td-list-line"><button className="td-doc-link" onClick={()=>choose(shootingTakesDocument)}><ListOrdered size={15}/><span>Shooting takes</span></button></div></div>
        <div className="td-list-item" data-current={viewingBeats}><div className="td-list-line"><button className="td-doc-link" aria-current={viewingBeats?'page':undefined} onClick={()=>choose(beatSheetDocumentId)}><ListOrdered size={15}/><span>Beat sheet</span></button></div></div>
        {listRows(documents,false)}{listRows(attachments.filter(row=>!isLink(row)),true)}</nav>
      </section>
      <section className="td-library-section td-links-section" aria-label="Links">
        <div className="td-list-head td-links-head"><h2>Links</h2>{!readOnly&&<button type="button" ref={linkTrigger} className="td-icon" title="Add link" aria-label="Add link" aria-expanded={form?.kind==='links'} onClick={()=>form?.kind==='links'?cancelForm():showForm({kind:'links'})}><Plus size={16}/><span className="td-visually-hidden">Add link</span></button>}</div>
        {form?.kind==='links'&&entryForm}
        {form?.kind==='links'&&error&&<p className="td-error" role="alert">{error}</p>}
        {links.length>0&&<nav className="td-doc-list td-link-list" aria-label="Reference links">{listRows(links,true)}</nav>}
      </section>
      {form?.kind!=='links'&&error&&<p className="td-error" role="alert">{error}</p>}
      {importing&&<p className="td-importing" role="status">Importing document…</p>}
      {kind!=='link'&&kind!=='google'&&documents.length>0&&<label className="td-project-summary-source"><span>Summary source</span><select aria-label="Project summary source" title="Default for screenplay scene summaries" value={defaultSource} disabled={readOnly}
        onChange={e=>{if(!readOnly)setProjectSummarySource(doc,sourceFromValue(e.target.value))}}><SummarySourceOptions doc={doc} selected={defaultSource}/></select></label>}
    </aside>
    {shots62&&<div style={{minWidth:0,flex:1,overflow:'hidden'}}><Overall60 only active locked={readOnly}/></div>}
    <div className="td-writing" style={{display:shots62?'none':undefined}} data-wide={wide} data-relaxed={relaxed} data-attachment={viewingAttachment}>

      {currentId===shootingTakesDocument?<ShootingTakesLog readOnly={readOnly} doc={doc}/>:viewingBeats?<BeatSheetDocument doc={doc} readOnly={readOnly}/>:current&&<><div className="td-scroll" key={currentId}><article className="td-paper">
        <header className="td-doc-title">
          <Title row={current} label={isReference?'Reference title':'Treatment title'} readOnly={readOnly} placeholder={isReference?'Untitled document':'Untitled treatment'}/>
        </header>
        {!readOnly&&<div className="td-clip-tools"><ReferenceActions doc={doc} selection={selection} readOnly={readOnly}/>{referenceRange?.sourceId===currentId&&<button type="button" title="Use the whole document" aria-label="Clear reference selection" onClick={()=>selectRange(null)}><X size={13}/></button>}</div>}
        {kind==='sheet'||kind==='slides'?<StructuredDocument key={currentId} row={process.env.KHP_AUTH && currentId===parent.qStudio.referenceId ? parent.qStudio.grid : current} readOnly={process.env.KHP_AUTH && currentId===parent.qStudio.referenceId ? parent.qStudio.locked : readOnly}/>:kind==='pdf'?<DocumentPDF doc={doc} row={current} title={fieldText(current,'title')} sourceId={currentId} onSelection={readOnly?undefined:selectRange}/>:kind==='google'||kind==='link'?<LinkedReference row={current}/>:isReference?<DocumentEditor initial row={current} name="body" label="Reference document body" placeholder="Start writing…" readOnly={readOnly} target={formatting}/>:
        <><DocumentEditor initial row={current} name="overview" label="Treatment overview" placeholder="Treatment overview…" readOnly={readOnly} target={formatting}/>
          <div className="td-section-head"><h3>Scenes</h3>{!readOnly&&<button aria-label="Add scene" onClick={()=>setFocusScene(addTreatmentScene(doc,current))}><Plus size={14}/>Add scene</button>}</div>
          {scenes.map(([id,row],i)=><section className="td-scene" key={id} data-treatment-scene={id}>
            <div className="td-scene-head"><span>{String(i+1).padStart(2,'0')}</span><Title row={row} label={'Treatment scene '+(i+1)+' title'} readOnly={readOnly} placeholder="Scene heading"/>
              {!readOnly&&<div className="td-menu-wrap" data-document-menu>
                <button className="td-icon" title={'Scene '+(i+1)+' options'} aria-label={'Scene '+(i+1)+' options'} aria-expanded={menu===id} data-menu-button={id} onClick={()=>toggle(id)}><MoreHorizontal size={16}/></button>
                {menu===id&&<div className="td-menu td-right-menu" role="group" aria-label={'Scene '+(i+1)+' options'}>
                  <button disabled={!i} onClick={()=>{moveTreatmentRow(doc,treatmentScenes(current),id,i-1);setMenu('')}}><ArrowUp size={13}/>Move earlier</button>
                  <button disabled={i===scenes.length-1} onClick={()=>{moveTreatmentRow(doc,treatmentScenes(current),id,i+1);setMenu('')}}><ArrowDown size={13}/>Move later</button>
                  {removeAction(id,'scene '+(i+1))}
                </div>}
              </div>}
            </div>
            <button type="button" hidden={readOnly} className="td-attach-section" title="Link this treatment section" onClick={()=>selectRange({sourceId:currentId,section:id,field:'synopsis'})}><Link2 size={12}/>Use section</button>
            <DocumentEditor row={row} name="synopsis" label={'Treatment scene '+(i+1)+' summary'} placeholder="Write a scene summary…" readOnly={readOnly} target={formatting}/>
          </section>)}</>}
      </article></div>
      {!viewingAttachment&&<div className="td-bottom">
        {!readOnly&&<DocumentToolbar key={currentId} target={formatting} undoManager={undoManager}/>}
        <div className="td-menu-wrap td-settings" data-document-menu>
          <button className="td-icon" title="Writing view settings" aria-label="Writing view settings" aria-expanded={menu==='settings'} data-menu-button="settings" onClick={()=>toggle('settings')}>
            <SlidersHorizontal size={16}/>
          </button>
          {menu==='settings'&&<div className="td-menu td-up-menu" role="group" aria-label="Writing view settings">
            <button aria-pressed={wide} onClick={()=>setWide(!wide)}>Wide page{wide&&<Check size={14}/>}</button>
            <button aria-pressed={relaxed} onClick={()=>setRelaxed(!relaxed)}>Relaxed line spacing{relaxed&&<Check size={14}/>}</button>
          </div>}
        </div>
      </div>}
    </>}
    </div>
  </section>
}
