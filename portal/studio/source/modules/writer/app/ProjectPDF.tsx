import {useEffect,useRef,useState} from 'react'
import {loadProjectPDF} from './projectPDFLibrary'
import type {TreatmentRow} from './treatments'
import type {PDFRegion,ClipSelection} from './documentReferenceClips'

type Props={row:TreatmentRow;title:string;sourceId?:string;onSelection?:(s:ClipSelection)=>void;initialPage:number;initialRegion?:PDFRegion;compact:boolean}
type Point={x:number;y:number}
const bound=(v:number)=>Math.max(0,Math.min(1,v))
function rect(a:Point,b:Point){
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)}
}
async function open(row:TreatmentRow){
  const hash=String(row.get('pdfHash')),size=Number(row.get('pdfBytes'))
  const [lib,buffer]=await Promise.all([
    loadProjectPDF(),
    parent.qStudio.readPDF(row.get('pdfFile'),hash,size),
  ])
  const data=new Uint8Array(buffer)
  if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))throw Error('Invalid PDF')
  const task=lib.getDocument({data:data.slice(),isEvalSupported:false,enableXfa:false,maxImageSize:24*1024*1024})
  try{
    const pdf=await task.promise
    return {pdf,lib,data,close:()=>task.destroy()}
  }catch(e){await task.destroy();throw e}
}

// Only the requested page and crop are rasterized. No raw file bytes or
// worker object URLs are written to the shared document or the device journal.
export async function projectThumbnail(row:TreatmentRow,n:number,region?:PDFRegion){
  const {pdf,close}=await open(row)
  try{
    const page=await pdf.getPage(n),view=page.getViewport({scale:1})
    const part=region||{x:0,y:0,width:1,height:1}
    const scale=Math.min(3,640/Math.max(1,view.width*part.width,view.height*part.height))
    const viewport=page.getViewport({scale})
    const canvas=document.createElement('canvas')
    canvas.width=Math.ceil(viewport.width*part.width)
    canvas.height=Math.ceil(viewport.height*part.height)
    await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport,
      transform:[1,0,0,1,-viewport.width*part.x,-viewport.height*part.y]}).promise
    return canvas.toDataURL('image/webp',.88)
  }finally{await close()}
}

// Track PDF graphics-state transforms so Select picture chooses the
// embedded image, including rotated pages and translated image positions.
async function images(page:any,view:any,lib:any){
  const {OPS,Util}=lib,ops=await page.getOperatorList(),stack=[],out:PDFRegion[]=[]
  let matrix=view.transform
  for(let i=0;i<ops.fnArray.length;i++){
    const op=ops.fnArray[i],args=ops.argsArray[i]
    if(op===OPS.save)stack.push(matrix)
    if(op===OPS.restore)matrix=stack.pop()||view.transform
    if(op===OPS.transform)matrix=Util.transform(matrix,args)
    if(op===OPS.paintImageXObject||op===OPS.paintInlineImageXObject||op===OPS.paintImageMaskXObject){
      const [a,b,c,d,e,f]=matrix
      const x=[e,e+a,e+c,e+a+c],y=[f,f+b,f+d,f+b+d]
      out.push(rect({x:bound(Math.min(...x)/view.width),y:bound(Math.min(...y)/view.height)},
        {x:bound(Math.max(...x)/view.width),y:bound(Math.max(...y)/view.height)}))
    }
  }
  return out.reverse()
}

export function ProjectPDF(props:Props){
  return <Page key={String(props.row.get('pdfHash'))+props.sourceId+props.initialPage} {...props}/>
}

function Page({row,title,sourceId,onSelection,initialPage,initialRegion,compact}:Props){
  const [file,ready]=useState<Awaited<ReturnType<typeof open>>>()
  const [page,jump]=useState(initialPage),[mode,tool]=useState('text')
  const [region,mark]=useState(initialRegion),[notice,report]=useState('Opening PDF…')
  const [url,download]=useState('')
  const pane=useRef<HTMLDivElement>(null),surface=useRef<HTMLDivElement>(null)
  const paper=useRef<HTMLCanvasElement>(null),text=useRef<HTMLDivElement>(null)
  const [width,resize]=useState(0),start=useRef<Point>(),pictures=useRef<PDFRegion[]>([])
  useEffect(()=>{
    let live=true,release=()=>{}
    const observer=new ResizeObserver(()=>resize(pane.current?.clientWidth||0))
    observer.observe(pane.current!)
    open(row).then(value=>{
      if(!live){void value.close();return}
      const url=URL.createObjectURL(new Blob([value.data],{type:'application/pdf'}))
      release=()=>{URL.revokeObjectURL(url);void value.close()}
      ready(value);download(url);jump(n=>Math.max(1,Math.min(n,value.pdf.numPages)))
    }).catch(()=>{if(live)report('Cannot open the PDF. Check the file and project access.')})
    return ()=>{live=false;observer.disconnect();release()}
  },[row])
  useEffect(()=>{
    if(!width||!file)return
    let live=true,render:any,layer:any
    const canvas=paper.current!,container=text.current!
    pictures.current=[];container.replaceChildren()
    report('Opening page…')
    file.pdf.getPage(page).then(async (p:any)=>{
      if(!live)return
      const base=p.getViewport({scale:1})
      const scale=Math.min((width-8)/base.width,3600/Math.max(base.width,base.height))
      if(scale<=0)return
      const view=p.getViewport({scale}),density=Math.min(2,devicePixelRatio||1,4096/Math.max(view.width,view.height))
      canvas.width=Math.ceil(view.width*density);canvas.height=Math.ceil(view.height*density)
      canvas.style.width=view.width+'px';canvas.style.height=view.height+'px'
      container.style.setProperty('--total-scale-factor',String(scale))
      container.style.setProperty('--scale-factor',String(scale))
      render=p.render({canvas,canvasContext:canvas.getContext('2d'),viewport:view,transform:[density,0,0,density,0,0]})
      await render.promise
      if(!live)return
      report('')
      const {lib}=file
      layer=new lib.TextLayer({textContentSource:p.streamTextContent(),container,viewport:view})
      const [,boxes]=await Promise.all([layer.render(),images(p,view,lib)])
      if(live)pictures.current=boxes
    }).catch(()=>{if(live)report('Page preview unavailable.')})
    return ()=>{live=false;render?.cancel();layer?.cancel()}
  },[file,page,width])
  const position=(e:React.PointerEvent)=>{
    const box=surface.current!.getBoundingClientRect()
    return {x:bound((e.clientX-box.left)/box.width),y:bound((e.clientY-box.top)/box.height)}
  }
  const end=(e:React.PointerEvent)=>{
    if(!sourceId||!onSelection)return
    if(mode==='text'){
      const selection=window.getSelection()
      if(selection?.anchorNode&&selection.focusNode&&text.current?.contains(selection.anchorNode)&&text.current.contains(selection.focusNode)){
        const quote=selection.toString().trim().slice(0,10000)
        if(quote)onSelection({sourceId,page,quote})
      }
      return
    }
    const origin=start.current
    start.current=undefined
    if(!origin)return
    const hit=mode==='picture'?pictures.current.find(r=>origin.x>=r.x&&origin.y>=r.y&&origin.x<=r.x+r.width&&origin.y<=r.y+r.height):rect(origin,position(e))
    if(hit&&hit.width&&hit.height){
      onSelection({sourceId,page,region:hit,picture:mode==='picture'})
      report('');mark(hit);tool('text')
    }else {mark(undefined);report('Choose an embedded picture or use Select region.')}
  }
  return <div className={'document-pdf-reader'+(compact?' document-pdf-mini':'')} style={{display:'flex',flexDirection:'column',minHeight:compact?160:360}}>
    {!compact&&<div className="document-reference-tools">
      {sourceId&&onSelection&&<>
        <button type="button" onClick={()=>{tool('text');mark(undefined);onSelection({sourceId,page})}}>Use page {page}</button>
        <button type="button" aria-pressed={mode==='region'} onClick={()=>tool(mode==='region'?'text':'region')}>{mode==='region'?'Cancel region':'Select region'}</button>
        <button type="button" aria-pressed={mode==='picture'} onClick={()=>tool(mode==='picture'?'text':'picture')}>{mode==='picture'?'Cancel picture selection':'Select picture'}</button>
      </>}
      {url&&<a href={url} download={(title||'Document').replace(/\.pdf$/i,'')+'.pdf'}>Download PDF</a>}
      {file&&<label style={{display:"inline-flex",gap:5,alignItems:"center",whiteSpace:"nowrap"}}>Page <input type="number" min={1} max={file.pdf.numPages} value={page} onChange={e=>{
        const n=e.currentTarget.valueAsNumber
        if(Number.isInteger(n)&&n>=1&&n<=file.pdf.numPages){jump(n);mark(undefined);tool('text')}
      }} style={{width:'4.5em'}}/> / {file.pdf.numPages}</label>}
    </div>}
    {notice&&<small role="status">{notice}</small>}
    <div ref={pane} style={{width:'100%',height:compact?'15rem':'62vh',overflow:'auto',background:'#e4e6e5'}}>
      <div ref={surface} style={{position:'relative',width:'fit-content',margin:'4px auto',cursor:mode==='text'?'text':'crosshair',touchAction:mode==='text'?'auto':'none'}}
        onPointerDown={e=>{if(mode!=='text'){start.current=position(e);e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}}}
        onPointerMove={e=>{if(mode==='region'&&start.current)mark(rect(start.current,position(e)))}}
        onPointerCancel={()=>{start.current=undefined;mark(undefined)}} onPointerUp={end}>
        <canvas aria-label={title+' · '+page} ref={paper} style={{display:'block',background:'#fff'}}/>
        <div ref={text} className="project-pdf-text" style={{pointerEvents:mode==='text'?'auto':'none'}}/>
        {region&&<div style={{pointerEvents:'none',position:'absolute',outline:'2px solid #347a77',background:'#37999925',left:region.x*100+'%',top:region.y*100+'%',width:region.width*100+'%',height:region.height*100+'%'}}/>}
      </div>
    </div>
  </div>
}
