'use client'
import {useDraftDismiss} from './useDraftDismiss'
import {useEffect,useId,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {AlignJustify,BookOpen,Columns2,Download,Languages as LanguageIcon,Pencil,Plus,Rows2,X} from 'lucide-react'
import {fontOptions} from './writing'
import {editorOrigin,orderedBlocks} from './model'
import type {Revision} from './revisions'
import {MarginRuler} from './MarginRuler'
import {LanguageManuscript,useLanguageUpdates} from './LanguageManuscript'
import {PdfVersionUpload} from './PdfVersionUpload'
import {TranslationAssistant} from './TranslationAssistant'
import {addLanguageVersion,commonLanguages,inLanguageScope,languageColor,languageName,languageOptions,languageScope,languageScopes,originalLanguage,parseLanguage,setLanguageColor,setLanguageScope,setOriginalLanguage,translationText,writeTranslation,type LanguageDisplay,type LanguageScope,type LanguageView} from './languageVersions'
export {LanguageManuscript} from './LanguageManuscript'
export type {LanguageDisplay,LanguageView} from './languageVersions'

const views=[
  {id:'replace',name:'Replace',hint:'Read the translated script',Icon:AlignJustify},
  {id:'inline',name:'Underneath',hint:'Place each translation beneath its original',Icon:Rows2},
  {id:'side',name:'Side by side',hint:'Pair each passage in the same row',Icon:Columns2},
  {id:'dual',name:'Split screen',hint:'Read the two screenplays with locked scrolling',Icon:BookOpen},
] as const
type ControlProps={doc:Y.Doc;value:LanguageDisplay;onChange:(value:LanguageDisplay)=>void;full?:boolean}
export function ScriptLanguageControl({doc,value,onChange,full=false}:ControlProps){
  useLanguageUpdates(doc)
  const choices=languageOptions(doc),source=originalLanguage(doc),current=choices.find(l=>l.code===value.language&&l.code!==source)?.code||''
  return <div className={'language-switches'+(full?' full':'')}>
    <label title="Script language"><LanguageIcon size={15} aria-hidden/><select aria-label="Script language" value={current} onChange={e=>onChange({...value,language:e.currentTarget.value})}>
      <option value="">{languageName(source)} · Original</option>{choices.filter(x=>x.code!==source).map(x=><option key={x.code} value={x.code}>{x.name}</option>)}</select></label>
    {full?<div className="language-layouts" role="group" aria-label="Language layout">
      {views.map(({id,name,hint,Icon})=><button key={id} type="button" aria-pressed={!!current&&value.view===id} disabled={choices.length<2} title={hint} onClick={()=>onChange({language:current||choices[1].code,view:id})}><Icon size={15} aria-hidden/>{name}</button>)}
    </div>:current&&<select aria-label="Language display" value={value.view} onChange={e=>onChange({...value,view:e.currentTarget.value as LanguageView})}>
      {views.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select>}
  </div>
}
type Props={doc:Y.Doc;readOnly:boolean;activeId?:string;onActive?:(id:string)=>void;revision?:Revision;value?:LanguageDisplay;onChange?:(value:LanguageDisplay)=>void}
export function Languages({doc,readOnly,activeId,onActive,revision,value:external,onChange}:Props){
  useLanguageUpdates(doc)
  const original=originalLanguage(doc),options=languageOptions(doc)
  const [local,setLocal]=useState<LanguageDisplay>(()=>({language:options[1]?.code||'',view:'inline'})),value=external||local
  const selected=options.some(v=>v.code===value.language&&v.code!==original)?value.language:''
  const [editing,edit]=useState<'original'|'new'|null>(null),[input,type]=useState(''),[error,setError]=useState('')
  const settingsRef=useDraftDismiss<HTMLFormElement>(!!editing,()=>edit(null))
  const [newScope,chooseScope]=useState<LanguageScope>('all')
  const [downloading,setDownloading]=useState(false),[pdfError,setPdfError]=useState('')
  async function download(){
    setDownloading(true);setPdfError('')
    try{const {downloadLanguagePDF}=await import('./languagePrint');await downloadLanguagePDF(doc,value)}
    catch(e){setPdfError(e instanceof Error?e.message:'Unable to download this PDF.')}
    finally{setDownloading(false)}
  }
  const listId=useId(),inputRef=useRef<HTMLInputElement>(null)
  useEffect(()=>{if(editing)inputRef.current?.select()},[editing])
  const choose=(next:LanguageDisplay)=>{setLocal(next);onChange?.(next)}
  const blocks=orderedBlocks(doc),scope=languageScope(doc,selected)
  const passages=selected?blocks.filter(b=>inLanguageScope(b.get('type'),scope)).map(block=>({
    id:block.get('id'),type:block.get('type'),sourceText:block.get('text').toString(),
    translatedText:translationText(doc,block.get('id'),selected)?.toString()||'',
  })):[]
  function open(mode:'original'|'new'){
    setError('');edit(mode);type(mode==='original'?languageName(original):'');chooseScope('all')
  }
  function save(){
    if(readOnly||!editing)return
    const result=editing==='original'?setOriginalLanguage(doc,input):addLanguageVersion(doc,input,newScope)
    if(result){setError(result);return}
    if(editing==='new')choose({language:parseLanguage(input),view:value.view})
    edit(null);setError('')
  }
  function apply(changes:{id:string;text:string}[]){
    if(readOnly||!selected)return
    const existing=new Map(passages.map(p=>[p.id,p]))
    doc.transact(()=>{for(const change of changes){
      const p=existing.get(change.id)
      if(p)writeTranslation(doc,p.id,selected,p.translatedText,change.text)
    }},editorOrigin)
  }
  const [uploaded,setUploaded]=useState<{language:string;text:string;id:number}|null>(null)
  const [settingsVisible,setSettingsVisible]=useState(true)
  return <section className="languages-workspace" aria-label="Language versions">
    <header className="languages-header"><h2>Languages</h2>
      {!readOnly&&<button type="button" onClick={()=>open('new')}><Plus size={14} aria-hidden/>Add version</button>}
      {!readOnly&&<PdfVersionUpload key={doc.guid+original} original={original} selected={selected} review={(text,language)=>{const message=addLanguageVersion(doc,language);if(message){setPdfError(message);return}setPdfError('');setSettingsVisible(true);setUploaded(prev=>({text,language,id:(prev?.id||0)+1}));choose({language,view:value.view})}}/>}
      <button type="button" aria-expanded={settingsVisible} title="Show or hide translation tools" onClick={()=>setSettingsVisible(!settingsVisible)}>{settingsVisible?'Hide tools':'Show tools'}</button>
      <button className="language-download" type="button" disabled={downloading} onClick={()=>void download()} title="Download the selected language layout as a PDF"><Download size={14} aria-hidden/>{downloading?'Preparing PDF…':'Download PDF'}</button>
    </header>
    {pdfError&&<p role="alert" className="language-pdf-error">{pdfError}</p>}
    <div className="language-controls"><ScriptLanguageControl full doc={doc} value={value} onChange={next=>{if(next.language!==value.language)setUploaded(null);choose(next)}}/>
      {!readOnly&&<button className="language-source-control" type="button" onClick={()=>open('original')} aria-label="Set original language" title="Set original language"><Pencil size={13} aria-hidden/>Original language</button>}
    </div>
    {settingsVisible&&<div className="language-inks" aria-label="Language text colors">
      {[original,...(selected?[selected]:[])].map(code=>{
        const fonts=doc.getMap<string>('languageFonts'),bold=doc.getMap<boolean>('languageBold')
        return <div className="language-type-controls" key={code}><label title={languageName(code)+' text color'}><input type="color" aria-label={languageName(code)+' text color'} value={languageColor(doc,code)} disabled={readOnly} onChange={e=>setLanguageColor(doc,code,e.target.value)}/>{languageName(code)}</label>
        <select aria-label={languageName(code)+' font'} value={fonts.get(code)||''} disabled={readOnly} onChange={e=>fonts.set(code,e.target.value)}><option value="">Script font</option>{fontOptions.map(f=><option key={f}>{f}</option>)}</select>
        <button type="button" title={'Bold '+languageName(code)} aria-label={'Bold '+languageName(code)} aria-pressed={!!bold.get(code)} disabled={readOnly} onClick={()=>bold.set(code,!bold.get(code))}><b>B</b></button></div>
      })}
    </div>}
    {editing&&!readOnly&&<form ref={settingsRef} className="language-settings" onSubmit={e=>{e.preventDefault();save()}}>
      <label>{editing==='new'?'Translation language':'Original language'}<input list={listId} ref={inputRef} autoFocus value={input} placeholder="Language name or code" onChange={e=>{type(e.target.value);setError('')}} onKeyDown={e=>{if(e.key==='Escape')edit(null)}}/></label>
      <datalist id={listId}>{commonLanguages.map(l=><option key={l.code} value={l.name}>{l.code}</option>)}</datalist>
      {editing==='new'&&<label>Translate<select value={newScope} onChange={e=>chooseScope(e.currentTarget.value as LanguageScope)}>{languageScopes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      <button type="submit">{editing==='new'?'Add':'Set language'}</button><button type="button" aria-label="Close language settings" onClick={()=>edit(null)}><X size={14}/></button>
      {error&&<span role="alert">{error}</span>}
    </form>}
    {selected&&settingsVisible&&<div className="language-version-tools"><label>Translate<select aria-label="Translation scope" value={scope} disabled={readOnly} onChange={e=>{if(!readOnly)setLanguageScope(doc,selected,e.currentTarget.value as LanguageScope)}}>{languageScopes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <small>{passages.filter(p=>p.translatedText.trim()).length} / {passages.length} passages</small>
      <TranslationAssistant key={doc.guid+selected+(uploaded?.id||0)} pdfText={uploaded?.language===selected?uploaded.text:undefined} doc={doc} sourceLocale={original} targetLocale={selected} blocks={passages} readOnly={readOnly} apply={apply}/></div>}
    <MarginRuler doc={doc} readOnly={readOnly}/><LanguageManuscript doc={doc} value={value} readOnly={readOnly} activeId={activeId} onActive={onActive} revision={revision}/>
  </section>
}
