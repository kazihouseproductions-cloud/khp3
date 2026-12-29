'use client'
import { useEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { getRows } from './model'
import { inLanguageScope, languageName, languageScopes, type LanguageScope } from './languageVersions'
import { createDeviceTranslator, deviceAvailability, googlePassageLink, type DeviceAvailability, type DeviceTranslator } from './deviceTranslation'
import { mapPdfTranslation,mapTranslation, readTranslationFile, readTranslationText, type MappedTranslation, type TranslationBlock } from './translationImport'
import './translationAssistant.css'

type Props={pdfText?:string;doc:Y.Doc;sourceLocale:string;targetLocale:string;blocks:TranslationBlock[];readOnly:boolean;apply:(changes:{id:string;text:string}[])=>void}
type Mode='Translate'|'Google Translate'|'Import'
type Review={rows:MappedTranslation[];before:Map<string,TranslationBlock>}
const previewSize=10
const simplify=(text:string,n=95)=>text.length>n?text.slice(0,n-1)+'…':text
export function TranslationAssistant(props:Props){
  const [open,setOpen]=useState(!!props.pdfText)
  if(props.readOnly)return null
  return <section className="translation-assistant"><button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>Translate or import</button>
    {open&&<AssistantPanel key={props.doc.guid+'/'+props.sourceLocale+'/'+props.targetLocale} {...props}/>}</section>
}
function AssistantPanel({pdfText,doc,sourceLocale,targetLocale,blocks,readOnly,apply}:Props){
  const [sentences,setSentences]=useState(false)
  const [mode,setMode]=useState<Mode>(pdfText?'Import':'Translate'),[scope,setScope]=useState<LanguageScope>('all'),[excluded,setExcluded]=useState<Set<string>>(new Set()),[includeExisting,setIncludeExisting]=useState(false)
  const [availability,setAvailability]=useState<DeviceAvailability|'checking'>('checking'),[busy,setBusy]=useState(''),[status,setStatus]=useState(''),[paste,setPaste]=useState(pdfText||'')
  const [review,setReview]=useState<Review|null>(null),[page,setPage]=useState(0),[googleIndex,setGoogleIndex]=useState(0),[googleDraft,setGoogleDraft]=useState(''),[assigning,setAssigning]=useState<number|null>(null)
  const handoff=useRef<TranslationBlock|null>(null)
  const file=useRef<HTMLInputElement>(null),controller=useRef<AbortController|null>(null),alive=useRef(true),workId=useRef(0)
  const eligible=blocks.filter(row=>row.sourceText.trim()&&inLanguageScope(row.type,scope)&&(includeExisting||!row.translatedText.trim()))
  const selected=eligible.filter(row=>!excluded.has(row.id)),selectedIds=new Set(selected.map(row=>row.id))
  const googleRow=selected[Math.min(googleIndex,selected.length-1)]
  const title=(block:TranslationBlock)=>block.type+' · '+simplify(block.sourceText,64)
  useEffect(()=>{
    let live=true;alive.current=true
    void deviceAvailability(sourceLocale,targetLocale).then(value=>{if(live)setAvailability(value)})
    return ()=>{live=false;alive.current=false;workId.current++;controller.current?.abort()}
  },[sourceLocale,targetLocale])
  useEffect(()=>{handoff.current=null;setGoogleDraft('')},[googleRow?.id])
  function goReview(rows:MappedTranslation[],before:Map<string,TranslationBlock>){
    setReview({rows,before});setPage(0);setAssigning(null);setStatus(rows.length?'':'No passages from this import match the current selection.')
  }
  function snapshot(){return new Map(selected.map(row=>[row.id,{...row}]))}
  function changeScope(next:LanguageScope){setScope(next);setExcluded(new Set());setGoogleIndex(0);setReview(null);setStatus('')}
  async function deviceTranslate(){
    if(!selected.length||busy||readOnly)return
    const run=++workId.current,abort=new AbortController(),before=snapshot(),rows:MappedTranslation[]=[]
    controller.current=abort
    const current=()=>alive.current&&run===workId.current&&!abort.signal.aborted
    let translator:DeviceTranslator|undefined
    try{
      setStatus('');setBusy('Preparing translation…')
      translator=await createDeviceTranslator(sourceLocale,targetLocale,abort.signal,value=>{if(current())setBusy('Downloading language model · '+value+'%')})
      for(const [i,row] of selected.entries()){
        if(!current())return
        setBusy('Translating '+(i+1)+' / '+selected.length)
        const segments=sentences&&row.type==='Dialogue'?(typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(sourceLocale,{granularity:'sentence'}).segment(row.sourceText)].map(v=>v.segment):row.sourceText.match(/[^.!?।]+[.!?।]*|[.!?।]+/gu)||[row.sourceText]):[row.sourceText]
        const translated:string[]=[]
        for(const segment of segments){if(!current())return;translated.push((await translator.translate(segment.trim(),{signal:abort.signal})).trim())}
        const text=translated.join(' ')
        if(text.trim())rows.push({id:row.id,text,method:'Source match'})
      }
      if(current())goReview(rows,before)
    }catch(error){
      if(current()){
        if(rows.length)goReview(rows,before)
        setStatus((rows.length?rows.length+' passages are ready for review. ':'')+(error instanceof Error?error.message:'Translation failed. Try another method.'))
      }
    }finally{translator?.destroy();if(current()){setBusy('');controller.current=null}}
  }
  function cancel(){workId.current++;controller.current?.abort();controller.current=null;setBusy('');setStatus('Translation canceled.')}
  async function importVersion(upload?:File){
    if(!selected.length||busy||readOnly)return
    const run=++workId.current,before=snapshot(),sourceIdSet=new Set(before.keys())
    const overrides=new Map(blocks.map(row=>[row.id,row]))
    const all=getRows(doc).map(row=>overrides.get(row.id)||{id:row.id,type:row.type,sourceText:row.text,translatedText:''})
    try{
      setStatus('');setBusy('Reading translation…')
      const isPdf=upload&&(upload.type==='application/pdf'||/\.pdf$/i.test(upload.name))
      if(isPdf||!upload&&pdfText&&paste===pdfText){
        const body=isPdf?await (await import('./pdfTranslation')).pdfTranslationText(upload!):paste
        if(alive.current&&run===workId.current)goReview(mapPdfTranslation(body,all,sourceIdSet,sourceLocale,targetLocale),before)
        return
      }
      const parsed=upload?await readTranslationFile(upload,sourceLocale,targetLocale):readTranslationText(paste,sourceLocale,targetLocale)
      if(alive.current&&run===workId.current)goReview(mapTranslation(parsed,all,sourceIdSet),before)
    }catch(error){if(alive.current&&run===workId.current)setStatus(error instanceof Error?error.message:'This translation could not be read.')}
    finally{if(alive.current&&run===workId.current)setBusy('')}
  }
  useEffect(()=>{if(pdfText)void importVersion()},[pdfText])
  function queueGoogle(){
    if(!googleRow||!googleDraft.trim())return
    const before=new Map(review?.before||snapshot()),rows=[...(review?.rows||[])]
    before.set(googleRow.id,handoff.current?.id===googleRow.id?handoff.current:{...googleRow})
    const i=rows.findIndex(row=>row.id===googleRow.id),entry:MappedTranslation={id:googleRow.id,text:googleDraft,method:'Manual'}
    if(i<0)rows.push(entry);else rows[i]=entry
    setReview({before,rows});setGoogleDraft('');setGoogleIndex(Math.min(googleIndex+1,selected.length-1));setStatus('')
  }
  function updateRow(index:number,patch:Partial<MappedTranslation>){setReview(prev=>prev?{...prev,rows:prev.rows.map((row,i)=>i===index?{...row,...patch}:row)}:prev)}
  const liveBlocks=new Map(blocks.map(row=>[row.id,row]))
  const clean=(id:string)=>{
    const before=review?.before.get(id),live=liveBlocks.get(id)
    return !!before&&!!live&&selectedIds.has(id)&&before.type===live.type&&before.sourceText===live.sourceText&&before.translatedText===live.translatedText
  }
  const prepared=review?.rows.filter(row=>row.id&&row.text.trim())||[]
  const valid=prepared.filter(row=>clean(row.id)),unique=new Set(valid.map(row=>row.id)).size===valid.length
  function accept(){
    if(!unique||!valid.length||readOnly||busy)return
    apply(valid.map(({id,text})=>({id,text})))
    const used=new Set(valid.map(row=>row.id)),left=(review?.rows||[]).filter(row=>!used.has(row.id))
    setReview(left.length&&review?{...review,rows:left}:null);setPage(0);setAssigning(null)
    setStatus(valid.length+(valid.length===1?' translation applied.':' translations applied.'))
  }
  const pageCount=Math.max(1,Math.ceil((review?.rows.length||0)/previewSize)),pageIndex=Math.min(page,pageCount-1)
  return <div className="translation-panel">
    <div className="translation-methods" aria-label="Translation method">{(['Translate','Google Translate','Import'] as Mode[]).map(option=><button type="button" key={option} aria-pressed={mode===option} disabled={!!busy} onClick={()=>{setMode(option);setStatus('')}}>{option}</button>)}</div>
    {mode==='Translate'&&<label><input type="checkbox" checked={sentences} disabled={!!busy} onChange={e=>setSentences(e.target.checked)}/>Translate dialogue sentence by sentence</label>}
    <details className="translation-choose"><summary>Choose passages <span>{selected.length}</span></summary>
      <div className="translation-filters"><label>Passages <select value={scope} disabled={!!busy} onChange={e=>changeScope(e.target.value as LanguageScope)}>{languageScopes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label><input type="checkbox" checked={includeExisting} disabled={!!busy} onChange={e=>{setIncludeExisting(e.target.checked);setReview(null)}}/> Include existing translations</label></div>
      <div className="translation-check-actions"><button type="button" disabled={!!busy} onClick={()=>setExcluded(new Set())}>Select all</button><button type="button" disabled={!!busy} onClick={()=>setExcluded(new Set(eligible.map(row=>row.id)))}>Clear selection</button></div>
      <div className="translation-choices">{eligible.map(row=><label key={row.id}><input type="checkbox" aria-label={title(row)} checked={!excluded.has(row.id)} disabled={!!busy} onChange={()=>{const next=new Set(excluded);if(next.has(row.id))next.delete(row.id);else next.add(row.id);setExcluded(next)}}/><small>{row.type}</small> <span>{simplify(row.sourceText,160)}</span></label>)}</div>
    </details>
    {mode==='Translate'&&<div className="translation-action">{availability==='checking'?<small>Checking on-device translation…</small>:availability==='unavailable'?<><p>On-device translation is unavailable for this language pair in this browser.</p><button type="button" onClick={()=>setMode('Google Translate')}>Use Google Translate</button></>:<button type="button" disabled={!selected.length||!!busy} onClick={()=>void deviceTranslate()}>{availability==='downloadable'?'Download model and translate': 'Translate on device'}</button>}{busy&&<button type="button" onClick={cancel}>Cancel</button>}</div>}
    {mode==='Google Translate'&&googleRow&&<div className="translation-handoff">
      <div className="translation-pager"><button type="button" aria-label="Previous source passage" disabled={googleIndex<=0} onClick={()=>setGoogleIndex(Math.max(0,googleIndex-1))}>‹</button><span>{Math.min(googleIndex+1,selected.length)} / {selected.length} · {googleRow.type}</span><button type="button" aria-label="Next source passage" disabled={googleIndex+1>=selected.length} onClick={()=>setGoogleIndex(googleIndex+1)}>›</button></div>
      <p key={googleRow.id} className="translation-source">{googleRow.sourceText}</p>
      <div className="translation-action"><a target="_blank" rel="noopener noreferrer" onClick={()=>{handoff.current={...googleRow}}} href={googlePassageLink(sourceLocale,targetLocale,googleRow.sourceText)}>{googleRow.sourceText.length<=4500?'Send this passage to Google Translate ↗':'Open Google Translate ↗'}</a>
      {googleRow.sourceText.length>4500&&<button type="button" onClick={()=>{navigator.clipboard?.writeText(googleRow.sourceText).then(()=>setStatus('Passage copied.')).catch(()=>setStatus('Select the passage above to copy it.'))}}>Copy passage</button>}</div>
      <textarea aria-label="Paste translated passage" placeholder={'Paste the '+languageName(targetLocale)+' translation'} value={googleDraft} onChange={e=>{handoff.current??={...googleRow};setGoogleDraft(e.target.value)}}/>
      <button type="button" disabled={!googleDraft.trim()} onClick={queueGoogle}>Add to review</button>
    </div>}
    {mode==='Import'&&<div className="translation-import"><div className="translation-action"><button type="button" disabled={!!busy||!selected.length} onClick={()=>file.current?.click()}>Choose translation file</button><small>PDF, DOCX, FDX, Fountain, TXT or TSV</small></div>
      <input hidden type="file" ref={file} accept=".pdf,.docx,.fdx,.fountain,.txt,.tsv,.md" aria-label="Upload translated screenplay" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importVersion(f)}}/>
      <textarea aria-label="Paste translation to import" placeholder="Paste translated passages, or two columns of original and translated text" value={paste} onChange={e=>setPaste(e.target.value)}/>
      <button type="button" disabled={!paste.trim()||!!busy||!selected.length} onClick={()=>void importVersion()}>Preview pasted translation</button></div>}
    {!selected.length&&<small>Choose at least one passage. Existing translations can be included under Choose passages.</small>}
    {busy&&<p role="status">{busy}</p>}{status&&<p role="status">{status}</p>}
    {!!review?.rows.length&&<section className="translation-review"><header><strong>Review translations</strong><span>{valid.length} ready</span></header>
      {review.rows.slice(pageIndex*previewSize,(pageIndex+1)*previewSize).map((row,offset)=>{
        const index=pageIndex*previewSize+offset,block=review.before.get(row.id)
        return <div key={index} className="translation-preview-row"><div className="translation-match">
          {assigning===index?<select autoFocus value={row.id} aria-label={'Assign passage '+(index+1)} onChange={e=>{updateRow(index,{id:e.target.value,method:'Manual'});setAssigning(null)}} onBlur={()=>setAssigning(null)}>
            <option value="">Skip passage</option>{[...review.before.values()].filter(b=>selectedIds.has(b.id)).map(b=><option key={b.id} value={b.id} disabled={b.id!==row.id&&review.rows.some(other=>other.id===b.id)}>{title(b)}</option>)}</select>
          :<button type="button" title={block?.sourceText||row.from} onClick={()=>setAssigning(index)}>{block?title(block):'Choose passage…'}</button>}
          <small>{row.id&&!clean(row.id)?'Changed or unselected':row.id?row.method:'Unmapped'}</small>
          {row.id&&<button type="button" aria-label={'Skip translation '+(index+1)} onClick={()=>updateRow(index,{id:''})}>×</button>}</div>
          {!row.id&&row.from&&<small>{simplify(row.from,120)}</small>}<textarea aria-label={'Translation '+(index+1)} value={row.text} onChange={e=>updateRow(index,{text:e.target.value})}/></div>
      })}
      <div className="translation-action">{pageCount>1&&<div className="translation-pager"><button type="button" aria-label="Previous preview page" disabled={!pageIndex} onClick={()=>setPage(pageIndex-1)}>‹</button><span>{pageIndex+1} / {pageCount}</span><button type="button" aria-label="Next preview page" disabled={pageIndex+1>=pageCount} onClick={()=>setPage(pageIndex+1)}>›</button></div>}
      <button type="button" disabled={!unique||!valid.length||!!busy} onClick={accept}>Apply {valid.length} {valid.length===1?'translation':'translations'}</button><button type="button" onClick={()=>{setReview(null);setStatus('')}}>Discard preview</button></div></section>}
  </div>
}
