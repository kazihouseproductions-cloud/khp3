'use client'
import { useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import {ProjectPDF} from './ProjectPDF'
import { editorOrigin } from './model'
import { addReference, referencesOf, type TreatmentRow } from './treatments'
import { pdfChunksOf } from './projectData'
import {validPDFRegion,type PDFRegion,type ClipSelection} from './documentReferenceClips'

const chunkBytes = 192 * 1024
const maxBytes = 32 * 1024 * 1024
const contentOrigin = Symbol('PDF attachment bytes')
export const isReferencePDF = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export async function importPDFReference(doc: Y.Doc, file: File, canWrite: () => boolean) {
  if (!canWrite()) throw Error('This document is read-only.')
  if (!file.size || file.size > maxBytes) throw Error('Choose a PDF up to 32 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw Error('This file does not contain a readable PDF.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hash = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('')
  if (!canWrite() || doc.isDestroyed) throw Error('The document changed before the PDF finished importing.')
  const pin=process.env.KHP_AUTH?await parent.qStudio.uploadPDF(file):null
  if (!canWrite() || doc.isDestroyed) throw Error('The document changed before the PDF finished importing.')
  const chunks = pdfChunksOf(doc)
  const count = Math.ceil(bytes.length / chunkBytes)
  // Publish the manifest after its immutable pieces. Each piece fits in a cloud
  // update and repeated imports reuse identical bytes, including after undo.
  for (let first = 0; !pin && first < count; first += 5) {
    doc.transact(() => {
      for (let index = first; index < Math.min(first + 5, count); index++) {
        const key = hash + '.' + index
        if (!chunks.has(key)) chunks.set(key, bytes.slice(index * chunkBytes, (index + 1) * chunkBytes))
      }
    }, contentOrigin)
  }
  let id = ''
  doc.transact(() => {
    id = addReference(doc, file.name.replace(/\.pdf$/i, '') || 'PDF')
    const row = referencesOf(doc).get(id)!
    row.set('kind', 'pdf')
    if(pin)row.set('pdfFile',{file_id:pin.file_id,version_id:pin.version_id})
    row.set('pdfHash', hash)
    row.set('pdfBytes', bytes.length)
    row.set('pdfChunks', count)
  }, editorOrigin)
  return id
}

function usePDFURL(doc:Y.Doc,row:TreatmentRow) {
  const hash = String(row.get('pdfHash')), count = Number(row.get('pdfChunks')), size = Number(row.get('pdfBytes'))
  const [asset, setAsset] = useState<{key: string; url: string} | null>(null)
  useEffect(() => {
    const chunks = pdfChunksOf(doc)
    let objectURL = ''
    const load = () => {
      if (objectURL || !Number.isSafeInteger(count) || count < 1 || count > Math.ceil(maxBytes / chunkBytes)) return
      const parts: BlobPart[] = []
      let length = 0
      for (let i = 0; i < count; i++) {
        const value = chunks.get(hash + '.' + i)
        if (!(value instanceof Uint8Array)) return
        parts.push(value as Uint8Array<ArrayBuffer>)
        length += value.length
      }
      if (length !== size) return
      objectURL = URL.createObjectURL(new Blob(parts, {type: 'application/pdf'}))
      setAsset({key: hash, url: objectURL})
    }
    load()
    chunks.observe(load)
    return () => { chunks.unobserve(load); if (objectURL) URL.revokeObjectURL(objectURL) }
  }, [doc, hash, count, size])
  return asset?.key===hash?asset.url:''
}
export function DocumentPDF({doc,row,title,sourceId,onSelection,initialPage=1,initialRegion,compact=false}:{doc:Y.Doc;row:TreatmentRow;title:string;sourceId?:string;onSelection?:(value:ClipSelection)=>void;initialPage?:number;initialRegion?:PDFRegion;compact?:boolean}){
  if(process.env.KHP_AUTH)return <ProjectPDF {...{row,title,sourceId,onSelection,initialPage,initialRegion,compact}}/>
  const url=usePDFURL(doc,row),iframe=useRef<HTMLIFrameElement>(null)
  const [page,setPage]=useState(initialPage),[mode,setMode]=useState('text'),[notice,report]=useState('')
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      if(event.origin!==location.origin||event.source!==iframe.current?.contentWindow||event.data?.type!=='cutroom-pdf-selection')return
      const data=event.data
      if(data.ready){iframe.current?.contentWindow?.postMessage({type:'cutroom-pdf-tool',mode},location.origin);return}
      if(!Number.isSafeInteger(data.page)||data.page<1||data.page>100000)return
      setPage(data.page)
      if(!sourceId||!onSelection||data.current)return
      if(data.notice){report('Choose an embedded picture, or use Select region to clip any part of the page.');return}
      if(validPDFRegion(data.region)){setMode('text');report('');onSelection({sourceId,page:data.page,region:data.region,picture:data.picture===true})}
      else if(typeof data.quote==='string'&&data.quote.trim())onSelection({sourceId,page:data.page,endPage:Number.isSafeInteger(data.endPage)?data.endPage:undefined,quote:data.quote.slice(0,10000)})
    }
    window.addEventListener('message',receive);return ()=>window.removeEventListener('message',receive)
  },[sourceId,onSelection,mode])
  if(!url)return <p role="status">Waiting for the PDF to finish syncing…</p>
  const options=new URLSearchParams({file:url,page:String(initialPage),...(initialRegion?{region:JSON.stringify(initialRegion)}:{}),...(compact?{single:'1'}:{})})
  const tool=(next:string)=>{setMode(next);report('');iframe.current?.contentWindow?.postMessage({type:'cutroom-pdf-tool',mode:next},location.origin)}
  return <div className={'document-pdf-reader'+(compact?' document-pdf-mini':'')} style={{display:'flex',flexDirection:'column',minHeight:compact?160:360}}>
    {!compact&&<div className="document-reference-tools">{sourceId&&onSelection&&<><button type="button" onClick={()=>{tool('text');onSelection({sourceId,page})}}>Use page {page}</button><button type="button" aria-pressed={mode==='region'} onClick={()=>tool(mode==='region'?'text':'region')}>{mode==='region'?'Cancel region':'Select region'}</button><button type="button" aria-pressed={mode==='picture'} onClick={()=>tool(mode==='picture'?'text':'picture')}>{mode==='picture'?'Cancel picture selection':'Select picture'}</button></>}<a href={url} download={(title||'Document').replace(/\.pdf$/i,'')+'.pdf'}>Download PDF</a></div>}
    {notice&&<small role="status">{notice}</small>}
    <iframe ref={iframe} title={title||'PDF document'} src={'/pdf-reader/index.html#'+options} onLoad={()=>{if(mode!=='text')tool(mode)}} style={{width:'100%',height:compact?'15rem':'62vh',border:0}}/>
  </div>
}
