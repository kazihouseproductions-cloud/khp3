'use client'
import {useDraftDismiss} from './useDraftDismiss'
import {useEffect,useRef,useState} from 'react'
import {Upload} from 'lucide-react'
import {commonLanguages,languageName,parseLanguage} from './languageVersions'
import {pdfTranslationText,suggestPdfLanguage} from './pdfTranslation'

export function PdfVersionUpload({original,selected,review}:{original:string;selected:string;review:(text:string,target:string)=>void}){
  const file=useRef<HTMLInputElement>(null),serial=useRef(0)
  const [busy,setBusy]=useState(false),[error,report]=useState(''),[text,setText]=useState(''),[target,choose]=useState('')
  useEffect(()=>()=>{serial.current++},[])
  const formRef=useDraftDismiss<HTMLFormElement>(!!text,()=>{setText('');report('')})
  async function read(upload:File){
    const run=++serial.current;setBusy(true);report('');setText('')
    try{
      const body=await pdfTranslationText(upload),guess=await suggestPdfLanguage(body,original)
      if(serial.current===run){setText(body);choose(guess||selected?languageName(guess||selected):'')}
    }catch(e){if(serial.current===run)report(e instanceof Error?e.message:'Unable to read the PDF.')}
    finally{if(serial.current===run)setBusy(false)}
  }
  return <div className="pdf-version-upload"><input hidden ref={file} type="file" accept=".pdf,application/pdf" aria-label="Upload language PDF" onChange={e=>{const upload=e.target.files?.[0];e.target.value='';if(upload)void read(upload)}}/>
    <button type="button" disabled={busy} onClick={()=>file.current?.click()}><Upload size={14}/>{busy?'Reading PDF…':'Import PDF'}</button>
    {text&&<form ref={formRef} onSubmit={e=>{e.preventDefault();const code=parseLanguage(target);if(!code||code===original){report('Choose the translated language.');return}review(text,code);setText('');report('')}}>
      <label>Translation language <input aria-label="PDF translation language" list="pdf-version-languages" value={target} onChange={e=>choose(e.target.value)}/></label>
      <datalist id="pdf-version-languages">{commonLanguages.filter(l=>l.code!==original).map(l=><option key={l.code} value={l.name}>{l.code}</option>)}</datalist>
      <button type="submit">Review {target?languageName(parseLanguage(target)||target):'passages'}</button><button type="button" onClick={()=>{setText('');report('')}}>Cancel</button></form>}
    {error&&<small role="alert">{error}</small>}</div>
}
