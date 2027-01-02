'use client'
import {FramedPhoto} from './PhotoPresentation'
import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {Check,Expand,Undo2} from 'lucide-react'
import type * as Y from 'yjs'
import {imageOrigin,imagesFor,removeImage,replaceImage,sceneKey,storeImage,type ImageRef} from './visualAssets'
import {screenplayLayout} from './sceneLayout'
import {ImageViewer} from './ImageViewer'
import {dropArtworkOnComment} from './artworkTargets'
import './inlineInk.css'
import {storeRaster} from './referenceImage'
import {postThread,type FeedbackAuthor} from './feedback'

type Point={x:number;y:number}
type Background='transparent'|'white'|'black'
type Stroke={color:string;width:number;points:Point[]}
type Pin={anchor:string;scene:string;x:number;y:number;w:number;h:number}
type Space={anchor:string;scene:string;margin:boolean;side:'left'|'right'}
type Group={background:Background;space:Space;strokes:Stroke[];id:string;revision?:number}
type Basis={left:number;top:number;scale:number}
type Placement={id:string;ref:ImageRef;left:number;top:number;width:number;height:number}
type Props={me:FeedbackAuthor;doc:Y.Doc;active:boolean;visible:boolean;readOnly?:boolean;close:()=>void;showMargin:()=>void;notify:(message:string)=>void}

function bounds(strokes:Stroke[]){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(const stroke of strokes)for(const point of stroke.points){
    const pad=stroke.width/2+2
    left=Math.min(left,point.x-pad);top=Math.min(top,point.y-pad);right=Math.max(right,point.x+pad);bottom=Math.max(bottom,point.y+pad)
  }
  return {x:left,y:top,w:Math.max(1,right-left),h:Math.max(1,bottom-top)}
}
function raster(strokes:Stroke[],box:ReturnType<typeof bounds>,background:Background){
  const scale=Math.min(2,1280/Math.max(box.w,box.h)),canvas=document.createElement('canvas')
  canvas.width=Math.ceil(box.w*scale);canvas.height=Math.ceil(box.h*scale)
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Drawing surface is unavailable.')
  if(background!=='transparent'){ctx.fillStyle=background;ctx.fillRect(0,0,canvas.width,canvas.height)}
  ctx.scale(scale,scale);ctx.translate(-box.x,-box.y);ctx.lineCap='round';ctx.lineJoin='round'
  for(const s of strokes){
    ctx.strokeStyle=ctx.fillStyle=s.color;ctx.lineWidth=s.width
    const [first,...rest]=s.points;ctx.beginPath()
    if(!rest.length){ctx.arc(first.x,first.y,s.width/2,0,Math.PI*2);ctx.fill();continue}
    ctx.moveTo(first.x,first.y);for(const p of rest)ctx.lineTo(p.x,p.y);ctx.stroke()
  }
  return canvas.toDataURL('image/png')
}
export function Doodle({me,doc,active,visible,readOnly=false,close,showMargin,notify}:Props){
  const backplate=useRef<SVGRectElement>(null)
  const host=useRef<HTMLDivElement>(null),path=useRef<SVGPathElement>(null),groups=useRef<Group[]>([])
  const gesture=useRef<{id:number;group:Group;stroke:Stroke;basis:Basis;origin:DOMRect}|null>(null)
  const [background,setBackground]=useState<Background>('transparent')
  const [color,setColor]=useState('#306c9a'),[width,setWidth]=useState(3),[count,setCount]=useState(0)
  const [items,setItems]=useState<Placement[]>([]),[view,setView]=useState<ImageRef|null>(null)
  const [shift,setShift]=useState<{id:string;x:number;y:number}|null>(null)
  const moving=useRef<{item:Placement;id:number;start:Point;at:Point;root:DOMRect;active:boolean}|null>(null)
  const [tools,setTools]=useState<HTMLElement|null>(null)
  const pins=doc.getMap<Pin>('pageDoodles')
  function paper(){return host.current?.parentElement?.querySelector<HTMLElement>('.sp-paper-host')}
  function field(id:string){return paper()?.querySelector<HTMLElement>('[data-block="'+CSS.escape(id)+'"]')}
  function basis(space:Space):Basis|null{
    const anchor=field(space.anchor),sheet=anchor?.closest('.sp-sheet')
    if(!anchor||!sheet)return null
    const page=sheet.getBoundingClientRect()
    return {left:space.margin&&space.side==='right'?page.right:page.left,top:anchor.getBoundingClientRect().top,scale:space.margin?1:page.width/816}
  }
  function measure(){
    const root=host.current
    if(!root)return
    if(!pins.size){setItems(prev=>prev.length?[]:prev);return}
    const rect=root.getBoundingClientRect(),result:Placement[]=[]
    for(const [id,pin] of pins){
      const image=imagesFor(doc,sceneKey(pin.scene)).find(im=>im.id===id)
      const pos=basis({...pin,margin:false,side:'right'})
      if(image&&pos)result.push({id,ref:image,left:pos.left-rect.left+pin.x*pos.scale,top:pos.top-rect.top+pin.y*pos.scale,width:pin.w*pos.scale,height:pin.h*pos.scale})
    }
    setItems(result)
  }
  useLayoutEffect(()=>{
    const page=paper(),root=host.current
    if(!page||!root)return
    let frame=0
    const changed=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)}
    const size=new ResizeObserver(changed);size.observe(root);size.observe(page)
    const mutations=new MutationObserver(changed);mutations.observe(page,{childList:true,subtree:true,attributes:true,characterData:true})
    doc.on('update',changed);measure()
    return()=>{cancelAnimationFrame(frame);doc.off('update',changed);size.disconnect();mutations.disconnect()}
  },[doc])
  useLayoutEffect(()=>{if(active)setTools(host.current?.closest('.main-area')?.querySelector<HTMLElement>('[data-doodle-tools]')||null)
    else{groups.current=[];gesture.current=null;setCount(0);setTools(null)}
  },[active])
  useEffect(()=>{
    if(!active)return
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close()}}
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[active,close])
  function spaceAt(x:number,y:number):Space|null{
    const pages=Array.from(paper()?.querySelectorAll<HTMLElement>('.sp-sheet[data-page]')||[])
    const page=pages.find(s=>{const b=s.getBoundingClientRect();return y<=b.bottom})||pages.at(-1)
    if(!page)return null
    const rect=page.getBoundingClientRect(),side=x<rect.left?'left':'right',margin=x<rect.left||x>rect.right
    const rows=Array.from(page.querySelectorAll<HTMLElement>('[data-block]'))
    const anchor=(rows.filter(n=>n.getBoundingClientRect().top<=y).at(-1)||rows[0])?.dataset.block
    if(!anchor)return null
    const scene=screenplayLayout(doc).sceneFor.get(anchor)
    return scene?{anchor:margin?scene:anchor,scene,margin,side}:null
  }
  function point(x:number,y:number,b:Basis){return {x:(x-b.left)/b.scale,y:(y-b.top)/b.scale}}
  function previewBackground(g:NonNullable<typeof gesture.current>){
    const rect=backplate.current;if(!rect)return
    const box=bounds(g.group.strokes)
    rect.setAttribute('x',String(g.basis.left-g.origin.left+box.x*g.basis.scale))
    rect.setAttribute('y',String(g.basis.top-g.origin.top+box.y*g.basis.scale))
    rect.setAttribute('width',String(box.w*g.basis.scale));rect.setAttribute('height',String(box.h*g.basis.scale))
    // Existing strokes are already visible in the saved bitmap beneath this layer.
    rect.setAttribute('fill',g.group.strokes.length===1&&g.group.background!=='transparent'?g.group.background:'none')
  }
  function begin(e:PointerEvent<SVGSVGElement>){
    if(!active||e.button!==0||gesture.current)return
    const next=spaceAt(e.clientX,e.clientY);if(!next)return
    let group=groups.current.at(-1),pos=group?basis(group.space):null
    let reuse=false
    if(group&&group.background===background&&pos&&group.space.scene===next.scene&&group.space.margin===next.margin&&(!next.margin||group.space.side===next.side)&&field(group.space.anchor)?.closest('.sp-sheet')===field(next.anchor)?.closest('.sp-sheet')){
      const p=point(e.clientX,e.clientY,pos),box=bounds(group.strokes),gap=56/pos.scale
      reuse=p.x>=box.x-gap&&p.x<=box.x+box.w+gap&&p.y>=box.y-gap&&p.y<=box.y+box.h+gap
    }
    if(!reuse||!group){group={background,space:next,strokes:[],id:''};pos=basis(next);if(!pos)return;groups.current.push(group)}
    if(!pos)return
    e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId)
    const origin=e.currentTarget.getBoundingClientRect(),p=point(e.clientX,e.clientY,pos)
    const stroke={color,width:width/pos.scale,points:[p]}
    group.strokes.push(stroke);gesture.current={id:e.pointerId,group,stroke,basis:pos,origin}
    previewBackground(gesture.current)
    path.current?.setAttribute('d','M'+(e.clientX-origin.left)+' '+(e.clientY-origin.top)+'l0 .01')
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const g=gesture.current;if(!g||g.id!==e.pointerId)return
    e.preventDefault()
    g.stroke.points.push(point(e.clientX,e.clientY,g.basis))
    if(g.group.strokes.length===1)previewBackground(g)
    path.current?.setAttribute('d',(path.current.getAttribute('d')||'')+' L'+(e.clientX-g.origin.left)+' '+(e.clientY-g.origin.top))
  }
  function commit(group:Group){
    const revision=group.revision=(group.revision||0)+1
    if(!process.env.KHP_AUTH||!group.strokes.length)return place(group)
    const task=(async()=>{
      // Coalesce adjacent pointer releases and ignore a replaced or undone stroke.
      await new Promise(resolve=>setTimeout(resolve,200))
      if(group.revision!==revision||doc.isDestroyed)return
      const src=await storeRaster(raster(group.strokes,bounds(group.strokes),group.background))
      if(group.revision===revision&&!doc.isDestroyed&&!parent.qStudio.view)place(group,src)
    })()
    parent.qStudio.trackArtwork(task)
    task.catch(()=>notify('Could not upload the drawing. Check project upload access.'))
  }
  function place(group:Group,saved?:string){
    if(!field(group.space.anchor))return
    const {scene,anchor,margin,side}=group.space,owner=sceneKey(scene)
    const prior=imagesFor(doc,owner).find(r=>r.id===group.id)
    doc.transact(()=>{
      if(!group.strokes.length){if(prior)removeImage(doc,prior);pins.delete(group.id);return}
      const box=bounds(group.strokes),src=saved||raster(group.strokes,box,group.background)
      if(prior)replaceImage(doc,prior,src);else group.id=storeImage(doc,owner,src,'Doodle','Concept')
      if(margin){
        const page=field(anchor)?.closest('.sp-sheet')?.getBoundingClientRect(),boardSide=host.current?.parentElement?.dataset.artSide||'right'
        const paperX=side==='left'?box.x:(page?.width||0)+box.x
        const x=boardSide==='left'?-paperX-box.w:paperX-(page?.width||0)
        doc.getMap('artMarginAnchors').set(group.id,{scene,block:anchor})
        doc.getMap('artBoardPositions').set(JSON.stringify([scene,group.id]),{x,y:box.y,w:box.w})
      }else pins.set(group.id,{scene,anchor,...box})
    },imageOrigin)
    if(margin&&group.strokes.length)showMargin()
    measure()
  }
  const caption53=useRef<HTMLTextAreaElement>(null)
  const sending=useRef(false)
  function send53(){
    if(sending.current||readOnly)return
    sending.current=true
    const task=postDrawing().catch(()=>notify("Could not upload drawing feedback.")).finally(()=>{sending.current=false})
    if(process.env.KHP_AUTH)parent.qStudio.trackArtwork(task)
  }
  async function postDrawing(){
    if(process.env.KHP_AUTH)await parent.qStudio.waitArtwork()
    const groups53=groups.current.filter(g=>g.id&&g.strokes.length)
    if(!groups53.length||gesture.current||readOnly)return
    const images=groups53.map(g=>({id:crypto.randomUUID(),name:'Drawing',sourceImageId:g.id,src:raster(g.strokes,bounds(g.strokes),g.background)}))
    if(process.env.KHP_AUTH){
      for(const image of images)image.src=await storeRaster(image.src,true)
      if(doc.isDestroyed||parent.qStudio.view)return
    }
    const id=postThread(doc,{blockId:groups53[0].space.anchor,quote:''},caption53.current?.value||'',me,images)
    if(!id)return notify('Could not post drawing feedback.')
    groups.current=[]
    close()
    notify('Drawing feedback posted')
  }
  function finish(e:PointerEvent<SVGSVGElement>){
    const g=gesture.current;if(!g||g.id!==e.pointerId)return
    gesture.current=null;backplate.current?.setAttribute('fill','none');path.current?.setAttribute('d','')
    try{commit(g.group);requestAnimationFrame(()=>caption53.current?.focus({preventScroll:true}));setCount(groups.current.reduce((sum,gr)=>sum+gr.strokes.length,0))
    }catch{notify('Could not save the drawing.')}
  }
  function undo(){
    const group=groups.current.at(-1);if(!group||gesture.current)return
    group.strokes.pop();commit(group);if(!group.strokes.length)groups.current.pop();setCount(Math.max(0,count-1))
  }
  function saveMove(item:Placement,dx:number,dy:number){
    const pin=pins.get(item.id),pos=pin&&basis({...pin,margin:false,side:'right'})
    if(!pin||!pos||!pos.scale||readOnly)return
    doc.transact(()=>pins.set(item.id,{...pin,x:pin.x+dx/pos.scale,y:pin.y+dy/pos.scale}),imageOrigin)
    measure()
  }
  function dragStart(e:PointerEvent<HTMLButtonElement>,item:Placement){
    const root=host.current
    if(active||readOnly||e.button!==0||!root||moving.current)return
    e.preventDefault();e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture?.(e.pointerId)
    moving.current={item,id:e.pointerId,start:{x:e.clientX,y:e.clientY},at:{x:0,y:0},root:root.getBoundingClientRect(),active:false}
  }
  function dragMove(e:PointerEvent<HTMLButtonElement>){
    const m=moving.current,now=host.current?.getBoundingClientRect()
    if(!m||!now||m.id!==e.pointerId)return
    const x=e.clientX-m.start.x+m.root.left-now.left,y=e.clientY-m.start.y+m.root.top-now.top
    if(!m.active&&Math.hypot(x,y)<3)return
    m.active=true;m.at={x,y};setShift({id:m.item.id,x,y})
  }
  function dragEnd(e:PointerEvent<HTMLButtonElement>,commit:boolean){
    const m=moving.current
    if(!m||m.id!==e.pointerId)return
    moving.current=null;setShift(null)
    if(commit&&m.active&&!readOnly&&!dropArtworkOnComment(doc,m.item.ref,e.clientX,e.clientY))saveMove(m.item,m.at.x,m.at.y)
  }
  return <div ref={host} className="inline-ink">
    {(visible||active)&&items.map(p=><div key={p.id} className="inline-ink-card" style={{left:p.left+(shift?.id===p.id?shift.x:0),top:p.top+(shift?.id===p.id?shift.y:0),width:p.width,height:p.height}}>
      {active||readOnly?<FramedPhoto doc={doc} image={p.ref} alt={p.ref.title||p.ref.name} draggable={false}/>:
        <button className="ink-move" aria-label="Move doodle" title="Drag to move · arrow keys to position" onPointerDown={e=>dragStart(e,p)} onPointerMove={dragMove}
          onPointerUp={e=>dragEnd(e,true)} onPointerCancel={e=>dragEnd(e,false)} onLostPointerCapture={e=>dragEnd(e,false)}
          onKeyDown={e=>{const step=e.shiftKey?20:4;const moves:Record<string,Point>={ArrowLeft:{x:-step,y:0},ArrowRight:{x:step,y:0},ArrowUp:{x:0,y:-step},ArrowDown:{x:0,y:step}}
            const move=moves[e.key];if(move){e.preventDefault();e.stopPropagation();saveMove(p,move.x,move.y)}}}>
          <FramedPhoto doc={doc} image={p.ref} alt={p.ref.title||p.ref.name} draggable={false}/></button>}
      {!active&&<button className="ink-examine" type="button" aria-label="Examine doodle" onClick={()=>setView(p.ref)}><Expand size={13}/></button>}
    </div>)}
    {active&&<svg className="inline-ink-surface" aria-label="Draw directly on the screenplay or its margin" onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      <rect ref={backplate} fill="none"/><path ref={path} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </svg>}
     {active&&count>0&&createPortal(<div className="inline-ink-tools ink53">
      <textarea ref={caption53} autoFocus rows={1} aria-label="Drawing feedback" placeholder="Optional note · Enter to send" onKeyDown={e=>{
        e.stopPropagation()
        if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send53()}
        if(e.key==='Escape')close()
      }}/>
      <button type="button" onClick={send53}>Send</button>
      <button type="button" title="Keep drawing without posting" onClick={close}><Check size={14}/> Done</button>
    </div>,document.body)}
    {active&&tools&&createPortal(<div className="inline-ink-tools">
      <select aria-label="Sketch background" title="Sketch background" value={background} onChange={e=>{const next=e.target.value as Background;setBackground(next);if(next==='black'&&color!=='#ffffff')setColor('#ffffff');else if(next!=='black'&&color==='#ffffff')setColor('#202420');const group=groups.current.at(-1);if(group&&!gesture.current){group.background=next;commit(group)}}}><option value="transparent">No background</option><option value="white">White background</option><option value="black">Black background</option></select>
      <label title="Ink color"><input type="color" aria-label="Ink color" value={color} onChange={e=>setColor(e.target.value)}/></label>
      <select aria-label="Pen width" value={width} onChange={e=>setWidth(+e.target.value)}>{[2,3,5,9,14].map(p=><option key={p} value={p}>{p} px</option>)}</select>
      <button aria-label="Undo last stroke" disabled={!count} onClick={undo}><Undo2 size={15}/></button>
      {!count&&<button onClick={close}><Check size={14}/> Done</button>}</div>,tools)}
    {view&&<ImageViewer image={view} close={()=>setView(null)}/>}
  </div>
}
