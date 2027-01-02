'use client'
import {useEffect,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {projectThumbnail} from './ProjectPDF'
import {pdfChunksOf} from './projectData'
import type {TreatmentRow} from './treatments'
import type {PDFRegion} from './documentReferenceClips'
type ThumbnailModule={pdfThumbnail:(hash:string,read:()=>Uint8Array|null,page:number,region?:PDFRegion)=>Promise<string>}
let loader:Promise<ThumbnailModule>|undefined
function loadModule(){
  const path=new URL('/pdf-reader/thumbnail.mjs',window.location.origin).href
  return loader??=import(/* webpackIgnore: true */ /* @vite-ignore */ path).catch(error=>{loader=undefined;throw error})
}
export function DocumentClipThumbnail({doc,row,page,region,title}:{doc:Y.Doc;row:TreatmentRow;page:number;region?:PDFRegion;title:string}){
  const host=useRef<HTMLDivElement>(null),[shown,show]=useState(false),[src,setSrc]=useState('')
  const hash=String(row.get('pdfHash')||''),size=Number(row.get('pdfBytes')||0),count=Number(row.get('pdfChunks')||0)
  const x=region?.x,y=region?.y,w=region?.width,h=region?.height
  useEffect(()=>{
    if(!host.current||typeof IntersectionObserver==='undefined')return
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){show(true);observer.disconnect()}},{rootMargin:'150px'})
    observer.observe(host.current);return()=>observer.disconnect()
  },[])
  useEffect(()=>{
    setSrc('')
    if(!shown||!hash||!Number.isSafeInteger(size)||size<1||size>32*1024*1024||!Number.isInteger(count)||count<1||count>171)return
    let live=true,busy=false
    if(process.env.KHP_AUTH){
      void projectThumbnail(row,page,region).then(next=>{if(live)setSrc(next)}).catch(()=>{})
      return ()=>{live=false}
    }
    const chunks=pdfChunksOf(doc)
    const read=()=>{
      const data=new Uint8Array(size);let offset=0
      for(let i=0;i<count;i++){const part=chunks.get(hash+'.'+i);if(!(part instanceof Uint8Array)||offset+part.length>size)return null;data.set(part,offset);offset+=part.length}
      return offset===size?data:null
    }
    const refresh=async()=>{
      if(busy||!chunks.has(hash+'.'+(count-1)))return
      busy=true
      try{const module=await loadModule();if(!live)return
        const bounds=x!=null&&y!=null&&w!=null&&h!=null?{x,y,width:w,height:h}:undefined
        const url=await module.pdfThumbnail(hash,read,page,bounds)
        if(live&&url){setSrc(url);chunks.unobserve(refresh)}
      }catch{/* The source reader remains available when a thumbnail cannot be rendered. */}
      finally{busy=false}
    }
    chunks.observe(refresh);void refresh()
    return ()=>{live=false;chunks.unobserve(refresh)}
  },[doc,shown,hash,size,count,page,x,y,w,h])
  return <div ref={host} className="document-clip-thumbnail">{src&&<img src={src} alt={title+' · '+(region?'region on ':'')+'page '+page} draggable={false}/>}</div>
}
