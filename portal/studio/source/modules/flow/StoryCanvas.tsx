import {Pipette,Upload,SlidersHorizontal,Type as Text62} from 'lucide-react'
import {createPortal} from 'react-dom'
import {pick40} from './Tools38'
import {Proxy39} from '../Board37'
import {composition37} from './composition37.js'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react'
import {MousePointer2, Paintbrush, Pencil, PenTool, Highlighter, SprayCan, Eraser, Move, ArrowUpRight, Square, Triangle, Circle, Minus, Layers, ImagePlus, Eye, EyeOff, Plus, Trash2, ArrowUp, ArrowDown, Undo2, Redo2, X, Copy, Grid3x3, PaintBucket, Blend, RotateCw} from 'lucide-react'
import './StoryCanvas.css'

let W=1280,H=720
type Point={x:number;y:number;p:number}
type Paint=HTMLCanvasElement
type Plane={group?:string;id:string;name:string;url?:string;opacity:number;scale:number;rotation:number;x:number;y:number;hidden?:boolean;paint?:Paint}
type Art={name:string;url?:string;preset?:string;category?:string;here?:boolean}
const tools={Move:MousePointer2,Text:Text62,Select:MousePointer2,Bucket:PaintBucket,Brush:Paintbrush,Pencil,Ink:PenTool,Marker:Highlighter,Airbrush:SprayCan,Eraser,Line:Minus,Arrow:ArrowUpRight,Box:Square,Triangle,Ellipse:Circle}
type Tool=keyof typeof tools
const palette=['#242d36','#536884','#267969','#c95b41','#f1bd5e','#ffffff']
const sheet=()=>{const a=document.createElement('canvas');a.width=W;a.height=H;return a}
function layer(name:string):Plane{return {id:crypto.randomUUID(),name,x:0,y:0,scale:1,rotation:0,opacity:1}}
function copy(source?:Paint){const a=sheet();if(source)a.getContext('2d')!.drawImage(source,0,0);return a}
function composite(planes:Plane[],target:Paint){
 const c=target.getContext('2d')!
 c.fillStyle='#fff';c.fillRect(0,0,W,H)
 for(const l of planes)if(!l.hidden&&l.paint){
  c.save();c.translate(W/2+l.x,H/2+l.y);c.rotate(l.rotation*Math.PI/180);c.scale(l.scale,l.scale);c.globalAlpha=l.opacity
  c.drawImage(l.paint,-W/2,-H/2);c.restore()
 }
}
async function bitmap(url:string){
 const admitted=process.env.KHP_AUTH
  ? /^\/api\/v1\/files\/[a-f0-9-]{36}\/versions\/[a-f0-9-]{36}\/content$/.test(url)
  : /^(?:\/media\/[a-fA-F0-9-]{36}$|data:image\/|blob:)/.test(url)
 if(!admitted)throw Error('Choose an image from this project')
 const image=new Image();image.src=url;await image.decode()
 const canvas=sheet(),ctx=canvas.getContext('2d')!,r=Math.min(W/image.width,H/image.height)
 ctx.drawImage(image,(W-r*image.width)/2,(H-r*image.height)/2,r*image.width,r*image.height)
 return canvas
}
function local(l:Plane,a:Point){
 const angle=-l.rotation*Math.PI/180,x=a.x-l.x-W/2,y=a.y-l.y-H/2
 return {x:W/2+(x*Math.cos(angle)-y*Math.sin(angle))/l.scale,y:H/2+(x*Math.sin(angle)+y*Math.cos(angle))/l.scale,p:a.p}
}
function stroke(c:CanvasRenderingContext2D,tool:Tool,points:Point[],color:string,size:number,fill:boolean,opacity:number,hard=1,outline=true){
 const a=points[0],b=points.at(-1)!
 c.save()
 c.strokeStyle=c.fillStyle=color;c.lineJoin=c.lineCap='round';c.lineWidth=size;c.globalAlpha=opacity
 if(['Line','Arrow','Box','Ellipse','Triangle'].includes(tool)){
  c.beginPath()
  if(tool==='Triangle'){c.moveTo((a.x+b.x)/2,a.y);c.lineTo(a.x,b.y);c.lineTo(b.x,b.y);c.closePath()}
  if(tool==='Box')c.rect(a.x,a.y,b.x-a.x,b.y-a.y)
  if(tool==='Ellipse')c.ellipse((a.x+b.x)/2,(a.y+b.y)/2,Math.abs(a.x-b.x)/2,Math.abs(a.y-b.y)/2,0,0,Math.PI*2)
  if(tool==='Line'||tool==='Arrow'){c.moveTo(a.x,a.y);c.lineTo(b.x,b.y)}
  if(fill)c.fill()
  if(outline||!fill)c.stroke()
  if(tool==='Arrow'){
   const t=Math.atan2(b.y-a.y,b.x-a.x),n=Math.min(25+size*1.6,Math.hypot(b.x-a.x,b.y-a.y)*.55)
   c.beginPath();c.moveTo(b.x,b.y)
   for(const d of [-.5,.5])c.lineTo(b.x-n*Math.cos(t+d),b.y-n*Math.sin(t+d))
   c.closePath();c.fill();c.stroke()
  }
 }else if(fill&&tool!=='Eraser'&&points.length>2){
  c.beginPath();c.moveTo(a.x,a.y);for(const p of points)c.lineTo(p.x,p.y)
  c.closePath();c.fill();c.stroke()
 }else if(tool==='Airbrush'||tool==='Brush'){
  const radius=tool==='Brush'?Math.max(1,size*b.p/2):size*2,x=a.x,y=a.y,n=Math.max(1,Math.ceil(Math.hypot(b.x-x,b.y-y)/Math.max(1,radius*.3)))
  const g=c.createRadialGradient(0,0,0,0,0,radius);g.addColorStop(tool==='Brush'?Math.min(.99,hard):0,color);g.addColorStop(1,color+'00');c.fillStyle=g;c.globalAlpha=opacity*b.p*(tool==='Brush'?1:.24)
  for(let j=1;j<=n;j++){c.save();c.translate(x+(b.x-x)*j/n,y+(b.y-y)*j/n);c.fillRect(-radius,-radius,radius*2,radius*2);c.restore()}
 }else{
  if(tool==='Eraser'){c.globalCompositeOperation='destination-out';c.globalAlpha=1}
  if(tool==='Marker'){c.globalAlpha=opacity*.45;c.lineCap='square'}
  if(tool==='Pencil')c.globalAlpha=opacity*(.25+b.p*.65)
  c.lineWidth=Math.max(.6,size*(a.p+b.p)/2)
  c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x+.001,b.y+.001);c.stroke()
  if(tool==='Pencil'){
   c.lineWidth=.85;c.globalAlpha=opacity*.16
   for(const k of [-.6,.6]){c.beginPath();c.moveTo(a.x+k*size,a.y+k);c.lineTo(b.x+k*size,b.y+k);c.stroke()}
  }
 }
 c.restore()
}
const backgrounds=['Hills','Interior','Cityscape','Perspective']
function template(name:string){
 const s=sheet(),c=s.getContext('2d')!;c.scale(s.width/1280,s.width/1280);const W=1280,H=720
 c.strokeStyle='#425364';c.lineWidth=3
 function path(points:number[][],fill?:string){
  c.beginPath();for(const [x,y] of points)c.lineTo(x,y)
  if(fill){c.fillStyle=fill;c.fill()}else c.stroke()
 }
 if(name==='Hills'){
  const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,'#9bc9da');g.addColorStop(1,'#ffe5bf');c.fillStyle=g;c.fillRect(0,0,W,H)
  c.fillStyle='#fff4ce';c.beginPath();c.arc(910,230,72,0,2*Math.PI);c.fill()
  for(let d=0;d<3;d++)path([[0,H],...Array.from({length:129},(_,i)=>[i*10,365+d*115+Math.cos(i/(9+d)+d*3)*50+Math.sin(i/7)*19]),[W,H]],['#9aaeb4','#689c92','#346b65'][d])
 }else if(name==='Cityscape'){
  c.fillStyle='#edf1f5';c.fillRect(0,0,W,H)
  for(let d=0;d<2;d++)for(let i=0;i<16;i++){
   const x=i*96-d*47,y=220+d*175+Math.cos(i*9+d)*95
   c.fillStyle=d?'#546579':'#9dacba';c.fillRect(x,y,94,H-y)
   c.fillStyle='#ffde98';for(let j=0;j<9;j++)if((j+i)%3)c.fillRect(x+12+(j%3)*26,y+20+Math.floor(j/3)*36,14,20)
  }
 }else if(name==='Interior'||name==='Perspective'){
  c.fillStyle='#f2efe9';c.fillRect(0,0,W,H)
  if(name==='Interior'){c.fillStyle='#e2eaf1';c.fillRect(245,130,790,460);c.strokeRect(245,130,790,460);for(const x of [0,W])for(const y of [0,H])path([[x,y],[x===0?245:1035,y===0?130:590]])}
  else{c.lineWidth=1.5;for(let i=-6;i<=6;i++)path([[640,308],[640+i*168,H]]);for(const y of [308,337,380,450,565,712])path([[0,y],[W,y]])}
 }else{
  c.lineWidth=23;c.lineJoin=c.lineCap='round'
  const run=name==='Run',reach=name==='Reach',sit=name==='Sit',neck=run?690:640
  c.fillStyle='#425364';c.beginPath();c.ellipse(neck+8,172,36,45,0,0,2*Math.PI);c.fill()
  path([[neck,232],[632,390]])
  path(run?[[580,324],[530,256],[neck,246],[739,298],[790,225]]:reach?[[557,378],[neck,250],[740,184],[789,112]]:[[560,386],[neck,250],[710,386]])
  path(run?[[435,430],[544,508],[636,390],[756,426],[732,566]]:sit?[[603,570],[602,405],[632,390],[760,392],[760,570]]:[[579,570],[632,390],[688,570]])
 }
 return s
}
function encode(c:Paint,type='image/png'){return new Promise<Blob>((ok,no)=>c.toBlob(blob=>blob?ok(blob):no(Error('Could not encode image')),type,.93))}
// Cache a tight bounding box for transform handles without sampling on every move.
const bounds=new WeakMap<Paint,{x:number;y:number;w:number;h:number}>()
function selection(paint:Paint){
 if(bounds.has(paint))return bounds.get(paint)!
 const thumb=document.createElement('canvas');thumb.width=160;thumb.height=90
 const ctx=thumb.getContext('2d')!
 ctx.drawImage(paint,0,0,160,90)
 const {data}=ctx.getImageData(0,0,160,90)
 let left=160,right=0,top=90,bottom=0
 for(let y=0;y<90;y++)for(let x=0;x<160;x++){
  if(!data[4*(y*160+x)+3])continue
  left=Math.min(x,left);right=Math.max(x+1,right);top=Math.min(y,top);bottom=Math.max(y+1,bottom)
 }
 if(left>=right||top>=bottom)return null
 const box={x:W/160*left,y:H/90*top,w:W/160*(right-left),h:H/90*(bottom-top)}
 bounds.set(paint,box);return box
}
function rotated(x:number,y:number,degrees:number){
 const a=degrees*Math.PI/180
 return {x:x*Math.cos(a)-y*Math.sin(a),y:x*Math.sin(a)+y*Math.cos(a)}
}
const sources=new WeakMap<Paint,string>()

function pixels37(source,x,y,mode,ink,tolerance=50){
 const paint=copy(source),ctx=paint.getContext('2d'),im=ctx.getImageData(0,0,W,H),d=im.data
 const lifted=sheet(),lc=lifted.getContext('2d'),part=lc.createImageData(W,H)
 const seen=new Uint8Array(W*H),stack=new Int32Array(W*H)
 let n=0
 function seed(i){if(!seen[i]){seen[i]=1;stack[n++]=i}}
 function visit(index){
  if(index<0||index>=W*H||seen[index])return
  const sample=d.slice(index*4,index*4+4)
  if(mode==='select'&&!sample[3])return
  seed(index)
  while(n){
   const i=stack[--n],k=i*4
   if(mode==='select'?!d[k+3]:Math.abs(d[k]-sample[0])+Math.abs(d[k+1]-sample[1])+Math.abs(d[k+2]-sample[2])+Math.abs(d[k+3]-sample[3])>(mode==='erase'?100:tolerance))continue
   if(mode==='select')part.data.set(d.subarray(k,k+4),k)
   if(mode==='fill'){for(let j=0;j<3;j++)d[k+j]=parseInt(ink.slice(1+j*2,3+j*2),16);d[k+3]=255}else d[k+3]=0
   if(i%W)seed(i-1);if(i%W<W-1)seed(i+1);if(i>=W)seed(i-W);if(i<W*H-W)seed(i+W)
  }
 }
 if(mode==='erase'){
  const b=selection(source)
  if(b){
   for(const left of [true,false])for(const top of [true,false]){
    const x=Math.round(b.x+(left?0:b.w-1)),y=Math.round(b.y+(top?0:b.h-1))
    for(let step=0;step<Math.ceil(W/160)+1;step++){
     const i=(y+(top?step:-step))*W+x+(left?step:-step)
     if(d[4*i+3]===255){visit(i);break}
    }
   }
  }
 }else visit(Math.floor(y)*W+Math.floor(x))
 ctx.putImageData(im,0,0);lc.putImageData(part,0,0)
 return {paint,lifted}
}
export default function StoryCanvas({player71,vertical71,pageTarget,tools41,preferences,panel,shot,onChange,registerFlush,previous,after=[],trace,fade,ghost,onion,addRef,libraryTab,widthPx,assets,clearTrace,setProxy,showProxy,tagDrop}:any){
 const [multi42,multi]=useState([])
 const [proxyLocal,previewProxy]=useState(panel.proxy39??!panel.image)
 const proxy=proxyLocal&&showProxy
 W=widthPx;H=W*9/16
 const [tolerance,limit]=useState(50),[outline,border]=useState(true),[tinted,tint]=useState(true),[direction,direct]=useState('Both')
 const [hard,hardness]=useState(.7),[brushes,brushSet]=useState(()=>JSON.parse(localStorage.brush37||'[]'))
 const [comp,options]=useState(['Background','Characters','Props','Camera']),[offset,shift]=useState({x:0,y:0})

 const q=(parent as any).qStudio
 function ensure42(ls){for(const n of ['Background','Middle ground','Foreground'])if(!ls.some(v=>v.name===n))ls.splice(n==='Background'?0:n==='Foreground'?ls.length:Math.max(1,ls.length-1),0,layer(n));return ls}
 const [planes,setPlanes]=useState<Plane[]>(()=>ensure42(panel.layers?.length?panel.layers.map((l:Plane)=>({...l,x:l.x*W/(panel.artWidth||1280),y:l.y*W/(panel.artWidth||1280)})):[{...layer('Background'),url:panel.image},layer('Middle ground'),layer('Foreground')]))
 const [active,choose]=useState(planes.at(-1)!.id),[tool,pick]=useState<Tool>(preferences.current.tool||'Pencil'),[color,ink]=useState(preferences.current.color||palette[0]),[size,width]=useState(preferences.current.size||3),[alpha,opacity]=useState(1)
 const [fill,solid]=useState(false),[grid,guide]=useState(false),[drawer,open]=useState('')
 const [busy,lock]=useState(true),[message,notice]=useState('')
 const surface=useRef<Paint>(null),file=useRef<HTMLInputElement>(null)
 const latest=useRef(planes),past=useRef<Plane[][]>([]),future=useRef<Plane[][]>([]),version=useRef(0),saved=useRef(0),writing=useRef<Promise<boolean>|null>(null),timer=useRef(0)
 const importing=useRef<Promise<void>|null>(null)
 const callback=useRef(onChange);callback.current=onChange
 useEffect(()=>{const fn=e=>ink(e.detail);window.addEventListener('ink38',fn);return()=>window.removeEventListener('ink38',fn)},[])
 const groupOf=l=>l.group||(['Foreground','Middle ground','Background'].includes(l.name)?l.name:'Middle ground')
 const current=planes.find(p=>p.id===active)||planes.at(-1)!
 useLayoutEffect(()=>{addRef.current=addArt;return()=>{addRef.current=null}},[planes,busy])
 const [chosen,select]=useState(true)
 const box=chosen&&tool==='Move'&&!current.hidden&&current.paint?selection(current.paint):null
 const gesture=useRef<null|{mode?:'scale'|'rotate';pointer:number;points:Point[];origin:Plane;draft:Plane;first:Point}>(null)
 function display(list:Plane[]){if(surface.current)composite(list,surface.current)}
 function repaint(next:Plane[],remember=true){
  if(remember){past.current.push(latest.current);if(past.current.length>14)past.current.shift();future.current=[]}
  ensure42(next);latest.current=next;setPlanes(next);display(next);version.current++;q.setDirty?.(true)
  if(!next.some(l=>l.id===active))choose(next.at(-1)!.id)
  clearTimeout(timer.current);timer.current=window.setTimeout(flush,650)
 }
 function flush():Promise<boolean>{
  clearTimeout(timer.current)
  if(importing.current)return importing.current.then(flush)
  if(writing.current)return writing.current
  if(version.current===saved.current)return Promise.resolve(true)
  writing.current=(async()=>{
   notice('Saving artwork…')
   try{
    while(saved.current<version.current){
     const n=version.current,list=latest.current,flat=sheet()
     composite(list,flat)
     const layers=await Promise.all(list.map(async ({paint,...rest})=>{
      if(paint&&!sources.has(paint))sources.set(paint,await q.upload(await encode(paint)))
      return {...rest,url:paint?sources.get(paint):undefined}
     }))
     if(version.current!==n)continue
     const image=await q.upload(await encode(flat,process.env.KHP_AUTH?'image/png':'image/webp'))
     if(version.current!==n)continue
     await callback.current({layers,image,artWidth:W});saved.current=n
    }
    notice('');return true
   }catch{notice('Upload failed · Retry');return false}
   finally{writing.current=null}
  })()
  return writing.current
 }
 useLayoutEffect(()=>{registerFlush?.(flush)})
 useEffect(()=>{
  let closed=false
  async function init(){
   try{
    await Promise.all(planes.map(async l=>{if(l.url){l.paint=await bitmap(l.url);sources.set(l.paint,l.url)}}))
    if(!closed){display(planes);lock(false)}
   }catch{if(!closed)notice('Image unavailable · Reopen this panel')}
  }
  init()
  function guard(e:BeforeUnloadEvent){if(importing.current||version.current!==saved.current){e.preventDefault();e.returnValue=''}}
  window.addEventListener('beforeunload',guard)
  return ()=>{window.removeEventListener('beforeunload',guard);closed=true;void flush()}
 },[])
 function change(patch:Partial<Plane>,target=current){
  const together=multi42.includes(target.id)&&Object.keys(patch).every(k=>['opacity','scale','rotation','hidden'].includes(k))
  repaint(latest.current.map(l=>l.id===target.id||together&&multi42.includes(l.id)?{...l,...patch}:l))
 }
 function insert(plane:Plane,back=false){
  repaint(back?[plane,...latest.current]:[...latest.current,plane]);choose(plane.id)
 }
 function reorder(i:number,step:number){const rows=[...planes];rows.splice(i+step,0,...rows.splice(i,1));repaint(rows)}
 function history(undo:boolean){
  const next=(undo?past:future).current.pop()
  if(next){(undo?future:past).current.push(latest.current);repaint(next,false)}
 }
 function point(e:PointerEvent){
  const r=surface.current!.getBoundingClientRect()
  return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height,p:e.pointerType==='pen'?Math.max(.1,e.pressure):1}
 }
 function drag(e:ReactPointer){
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return
  const batch=e.nativeEvent.getCoalescedEvents?.()
  const events=batch?.length?batch:[e.nativeEvent]
  for(const event of events){
   const world=point(event),p=local(g.origin,world)
   if(tool==='Move'){
    if(g.mode&&box){
     // Hold the visible artwork's center still, including when it's off axis.
     const ox=box.x+box.w/2-W/2,oy=box.y+box.h/2-H/2
     const offset=rotated(ox*g.origin.scale,oy*g.origin.scale,g.origin.rotation)
     const cx=W/2+g.origin.x+offset.x,cy=H/2+g.origin.y+offset.y
     if(g.mode==='scale'){
      const factor=Math.hypot(world.x-cx,world.y-cy)/Math.max(1,Math.hypot(g.first.x-cx,g.first.y-cy))
      g.draft.scale=Math.min(4,Math.max(.05,g.origin.scale*factor))
     }else{
      const delta=Math.atan2(world.y-cy,world.x-cx)-Math.atan2(g.first.y-cy,g.first.x-cx)
      g.draft.rotation=((g.origin.rotation+delta*180/Math.PI+900)%360)-180
     }
     const next=rotated(ox*g.draft.scale,oy*g.draft.scale,g.draft.rotation)
     g.draft.x=cx-next.x-W/2;g.draft.y=cy-next.y-H/2
    }else{
     g.draft.x=g.origin.x+world.x-g.first.x;g.draft.y=g.origin.y+world.y-g.first.y
    }
    continue
   }
   const c=g.draft.paint!.getContext('2d')!,last=g.points.at(-1)!
   g.points.push(p)
   const close=fill&&tool!=='Eraser'
   if(close||['Arrow','Line','Ellipse','Box','Triangle'].includes(tool)){
    c.clearRect(0,0,W,H);if(g.origin.paint)c.drawImage(g.origin.paint,0,0)
    stroke(c,tool,g.points,color,size,close,alpha,hard,outline)
   }else stroke(c,tool,[last,p],color,size,false,alpha,hard)
  }
  const list=latest.current.map(l=>l.id===g.origin.id?{...g.draft}:l)
  display(list)
  if(tool==='Move')setPlanes(list)
 }
 function handle(mode:'scale'|'rotate',e:ReactPointer){
  if(busy||gesture.current||e.button!==0||q.view)return
  e.preventDefault();surface.current!.setPointerCapture(e.pointerId)
  gesture.current={mode,pointer:e.pointerId,origin:current,draft:{...current},first:point(e.nativeEvent),points:[]}
 }
 function start(e:ReactPointer<HTMLCanvasElement>){
  if(drawer&&drawer!=='Layers')open('')
  if(busy||gesture.current||e.button!==0||q.view)return
  if(current.hidden){open('Layers');return}
  e.preventDefault();e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId)
  const first=point(e.nativeEvent),draft={...current}
  if(tool==='Text'){
   const text=prompt('Text')?.trim();if(!text)return
   const paint=sheet(),ctx=paint.getContext('2d'),height=Math.max(18,size*4)
   ctx.fillStyle=color;ctx.globalAlpha=alpha;ctx.font=height+'px sans-serif';ctx.textBaseline='middle'
   ctx.fillText(text,first.x,first.y,W-first.x)
   insert({...layer(text),paint,group:groupOf(current)});pick('Move');select(true);return
  }
  const pt=local(current,first)
  if(tool==='Move'&&!e.shiftKey){
   const hit=[...planes].reverse().find(l=>{const t=local(l,first);return !l.hidden&&l.paint&&l.paint.getContext('2d').getImageData(t.x,t.y,1,1).data[3]})
   if(!hit){select(false);return}
   select(true)
   if(hit!==current){choose(hit.id);gesture.current={pointer:e.pointerId,points:[],origin:hit,draft:{...hit},first};return}
  }
  if(tool==='Select'||tool==='Move'&&e.shiftKey||tool==='Bucket'){
   if(pt.x<0||pt.x>=W||pt.y<0||pt.y>=H)return
   const {paint,lifted}=pixels37(current.paint,pt.x,pt.y,tool!=='Bucket'?'select':'fill',color,tolerance)
   if(tool==='Bucket'){change({paint});return}
   if(!selection(lifted))return
   const part={...current,name:'Selection',id:crypto.randomUUID(),paint:lifted}
   repaint(planes.flatMap(l=>l===current?[{...l,paint},part]:[l]));choose(part.id);select(true);pick('Move');return
  }
  if(!['Move','Eraser'].includes(tool)&&(current.scale!==1||current.x||current.y||current.rotation||['Box','Ellipse','Triangle','Line','Arrow'].includes(tool)||current.url)){
   const fresh={...layer(tool+' '+(planes.length+1)),group:groupOf(current)}
   insert(fresh)
   gesture.current={pointer:e.pointerId,points:[first],origin:fresh,draft:{...fresh,paint:sheet()},first}
   return
  }
  if(tool!=='Move')draft.paint=copy(current.paint)
  gesture.current={pointer:e.pointerId,points:[local(current,first)],origin:current,draft,first}
  drag(e)
 }
 function end(e:ReactPointer){
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return
  if(g.points.length===1&&tool!=='Move'&&e.type==='pointerup')drag(e)
  gesture.current=null
  if(e.type==='pointercancel'){display(latest.current);setPlanes(latest.current);return}
  change(g.draft,g.origin)
 }
 function addArt(a:Art,f?:File){
  if(busy||q.view||importing.current)return
  importing.current=loadArt(a,f).finally(()=>{importing.current=null})
 }
 async function loadArt(a:Art,f?:File){
  lock(true)
  try{
   const url=f?URL.createObjectURL(f):a.url
   let paint:Paint
   try{paint=url?await bitmap(url):template(a.name)}finally{if(f&&url)URL.revokeObjectURL(url)}
   const back=backgrounds.includes(a.name)||!!f
   insert({...layer(a.name),paint,scale:back||a.preset?1:.75},back)
   if(back)choose(current.id)
   select(true);pick(back?'Pencil':'Move');open('')
  }catch{notice('Unable to load this image');window.setTimeout(()=>notice(''),3000)}
  finally{lock(false)}
 }
 const items=assets||[]
 const art:Art[]=items.flatMap((i:any)=>(i.pictures||[]).filter((f:any)=>f.url).map((f:any)=>({
  name:i.name,url:f.url,category:i.category,here:!!shot.sceneId&&(i.anchor===shot.sceneId||i.anchors?.includes(shot.sceneId))||shot.tags?.includes(i.name)
 })))
 function drop(e:React.DragEvent){
  e.preventDefault();e.stopPropagation()
  const f=e.dataTransfer.files[0]
  if(f)return void addArt({name:f.name},f)
  try{
   const asset=e.dataTransfer.getData('application/x-asset35')
   if(asset)return void addArt(JSON.parse(asset))
   const source=JSON.parse(e.dataTransfer.getData('application/x-desk'))
   const item=art.find(a=>a.name===source.name)
   if(item)return void addArt(item)
  }catch{}
  notice('Add a picture to this item first');setTimeout(()=>notice(''),2200)
 }
 useEffect(()=>{
  function paste(e:ClipboardEvent){
   if((e.target as HTMLElement)?.closest('input,textarea,[contenteditable]'))return
   const f=e.clipboardData?.files?.[0]
   if(f?.type.startsWith('image/')){e.preventDefault();void addArt({name:'Pasted image'},f)}
  }
  function away(e:Event){if(!(e.target as Element)?.closest('.sc36,.sc36Field'))select(false);if(!(e.target as Element)?.closest('.sc36Drawer,.sc36Top,.sc36Foot'))open('')}
  document.addEventListener('paste',paste);document.addEventListener('pointerdown',away)
  return ()=>{document.removeEventListener('paste',paste);document.removeEventListener('pointerdown',away)}
 })
 async function compose(){
  if(busy||importing.current)return
  lock(true);open('')
  const plan=composition37(art,shot,comp),result=[]
  try{
   for(const {asset,scale,x,y} of plan){
    const paint=await bitmap(asset.url)
    result.push({...layer(asset.name),paint,scale,x:W*x,y:H*y})
   }
   if(!result.length){notice('No matching scene artwork');setTimeout(()=>notice(''),3000);return}
   const bg=plan[0].back?result.shift():null
   const top=result.at(-1)||bg
   repaint([...(bg?[bg]:[]),...latest.current,...result]);choose(top.id);select(true);pick('Move')
  }catch{notice('Artwork unavailable')}finally{lock(false)}
 }
 preferences.current={tool,color,size}
 function toggle(key:string){open(drawer===key?'':key)}
 function slider(label:string,value:number,a:number,b:number,set:(v:number)=>void,step=1){
  return <label title={label}>{label}<input aria-label={label} type="range" min={a} max={b} step={step} value={value} onChange={e=>set(+e.target.value)}/><output>{Math.round(value)}{label==='Size'?'':label==='Rotate'?'°':'%'}</output></label>
 }
 return <div className="sc36" onKeyDown={e=>{
  if((e.target as HTMLElement).matches('input[type=text],input[type=search]'))return
  if(e.key==='Escape'){open('');select(false)}
  if((e.key==='Delete'||e.key==='Backspace')&&tool==='Move'&&chosen&&!busy){e.preventDefault();if(planes.length>1)repaint(planes.filter(l=>l!==current));else change({paint:undefined,url:undefined});select(false)}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&(e.shiftKey?future:past).current.length){e.preventDefault();e.stopPropagation();history(!e.shiftKey)}
 }}>
  {((field)=>pageTarget?createPortal(field,pageTarget):field)(
  <div className="sc36Field" onPointerDown={e=>{if(e.target===e.currentTarget)select(false)}} onDragOver={e=>e.preventDefault()} onDrop={e=>{if(e.dataTransfer.getData('text/x-story-tag'))return tagDrop(e);const c=e.dataTransfer.getData('text/x-color');if(c){e.preventDefault();ink(c)}else drop(e)}}>
   <div className="sc36Paper" data-grid={grid||undefined}>
    <canvas aria-label="Storyboard drawing" tabIndex={0} width={W} height={H} ref={surface} style={{cursor:busy?'wait':current.hidden?'not-allowed':tool==='Move'?'move':'crosshair'}} onPointerDown={start} onPointerMove={drag} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>
    <svg style={{position:'absolute',width:0,height:0}}><defs>{['past','future'].map((n,i)=><filter id={n} key={n} colorInterpolationFilters="sRGB"><feColorMatrix values={(i?'0.3 0.59 0.11 0 0 0 0 0 0 1':'0 0 0 0 1 0.3 0.59 0.11 0 0')+' 0.3 0.59 0.11 0 0 0 0 0 1 0'}/></filter>)}</defs></svg>
    {[direction==='Next'?[]:previous,direction==='Previous'?[]:after].map((row,j)=>row.slice(0,ghost).map((src,i)=>src&&<img key={i} className="sc36Ghost" style={{opacity:.5/(i+1),filter:tinted?(j?'url(#future)':'url(#past)'):'none'}} src={src} draggable={false} alt=""/>))}
    {proxy&&<div style={{position:'absolute',inset:0,pointerEvents:'none',mixBlendMode:'multiply',opacity:.5}}><Proxy39 shot={shot} assets={assets}/></div>}
    {trace&&fade>0&&<img src={trace} className="sc36Ghost" style={{opacity:fade/100}}/>}
    {box&&<div className="sc36Handles" style={{
     width:100*box.w*current.scale/W+'%',height:100*box.h*current.scale/H+'%',
     left:100*(W/2+current.x+current.scale*(box.x-W/2))/W+'%',
     top:100*(H/2+current.y+current.scale*(box.y-H/2))/H+'%',
     transformOrigin:100*(W/2-box.x)/box.w+'% '+100*(H/2-box.y)/box.h+'%',
     transform:'rotate('+current.rotation+'deg)'}}>
     {['0%','100%'].flatMap(left=>['0%','100%'].map(top=><button title="Scale layer" key={left+top} style={{left,top}} onPointerDown={e=>handle('scale',e)}/>))}
     <button className="sc36Turn" title="Rotate layer" onPointerDown={e=>handle('rotate',e)}><RotateCw/></button>
    </div>}
   </div>
  </div>
  )}
  {player71&&createPortal(<><button disabled={busy} onClick={()=>toggle('Auto Comp')}>Auto Comp…</button>   <label><Blend/> Onion skin<select value={ghost} onChange={e=>onion(+e.target.value)}>{[0,1,2,3,4].map(n=><option key={n} value={n}>{n||'Off'}</option>)}</select></label>
   {!!ghost&&<><select aria-label="Onion direction" value={direction} onChange={e=>direct(e.target.value)}>{['Both','Previous','Next'].map(v=><option key={v}>{v}</option>)}</select><button aria-pressed={tinted} onClick={()=>tint(!tinted)}>Tint</button></>}
   <button disabled={busy} onClick={()=>change({paint:undefined,url:undefined})}>Clear</button>
   <button aria-pressed={proxy} onClick={()=>{previewProxy(!proxy);setProxy?.(!proxy)}}>Proxy layer</button><button disabled={busy} onClick={()=>{previewProxy(false);setProxy?.(false);clearTrace?.();onion(0);select(false);open('');repaint([layer('Background'),layer('Middle ground'),layer('Foreground')])}}>Clear all</button>
</>,player71)}
  <div className="toolbox41">{tools41}
  <div className="sc36Top">
   <button title="Undo drawing" onClick={()=>history(true)} disabled={!past.current.length}><Undo2/></button>
   <button title="Redo drawing" onClick={()=>history(false)} disabled={!future.current.length}><Redo2/></button>
   <span/>
   {(Object.keys(tools) as Tool[]).filter(n=>n!=='Select').map(name=>{const Icon=tools[name];return <button key={name} title={name==='Move'?'Select and move · Shift to lift a shape':name} aria-label={name} aria-pressed={tool===name} onClick={()=>{select(true);pick(name);open('');width(({Pencil:3,Brush:22,Ink:4,Airbrush:41,Marker:28,Eraser:35} as any)[name]||7)}}><Icon/></button>})}
   <button title="Eyedropper" onClick={()=>pick40(ink)}>{vertical71?<Pipette/>:"Pick"}</button><button title="Rule of thirds"  aria-label="Rule of thirds" aria-pressed={grid} onClick={()=>guide(!grid)}><Grid3x3/></button>
   <span/>
   <button title="Library and references" aria-expanded={drawer==='Library'} onClick={libraryTab}><ImagePlus/> Library</button>
   <button title="Import" onClick={()=>file.current?.click()}>{vertical71?<Upload/>:"Import"}</button>
   <button title="Layers" aria-expanded={drawer==='Layers'} onClick={()=>toggle('Layers')}><Layers/> Layers</button>
  </div>
  {vertical71&&<button className="adjust71" title="Color, size, density and layer settings" style={{borderBottom:'5px solid '+color}} onClick={e=>{
 const props=e.currentTarget.nextElementSibling
 if(props.matches(':popover-open'))return props.hidePopover()
 const r=e.currentTarget.getBoundingClientRect()
 props.style.top=Math.max(4,Math.min(r.top,innerHeight-330))+'px';props.style.left=r.right+6+'px';props.showPopover()
 }}><SlidersHorizontal size={16}/></button>}
  <div key={String(vertical71)} popover={vertical71?'auto':undefined} className="sc36Props">
   {tool==='Move'?<>
    {slider('Scale',current.scale*100,5,400,v=>change({scale:v/100}))}
    {slider('Rotate',current.rotation,-180,180,v=>change({rotation:v}))}
    {slider('Opacity',current.opacity*100,0,100,v=>change({opacity:v/100}))}
    <button onClick={()=>change({x:0,y:0,rotation:0,scale:1,opacity:1})}>Reset</button>
   </>:<>
    <input type="color" title="Ink color" value={color} onChange={e=>ink(e.target.value)}/>
    {palette.map(p=><button key={p} aria-label={'Use '+p} style={{"--swatch":p} as any} className="sc36Color" aria-pressed={p===color} onClick={()=>ink(p)}/>)}
    {tool==='Bucket'?slider('Tolerance',tolerance,0,500,limit):slider('Size',size,1,tool==='Eraser'?350:180,width)}
    {['Box','Ellipse','Triangle'].includes(tool)&&<button aria-pressed={outline} onClick={()=>{if(outline)solid(true);border(!outline)}}>Border</button>}
    {tool!=='Eraser'&&slider('Density',alpha*100,1,100,v=>opacity(v/100))}
    {tool==='Brush'&&slider('Hardness',hard*100,0,100,v=>hardness(v/100))}
    <button onClick={()=>{const name=prompt('Brush name');if(name){const a=[...brushes,{name,tool,size,color,hard,alpha}];brushSet(a);localStorage.brush37=JSON.stringify(a)}}}>Save brush</button>
    {!!brushes.length&&<select value="" onChange={e=>{const a=brushes[e.target.value];if(a){pick(a.tool);width(a.size);ink(a.color);hardness(a.hard);opacity(a.alpha)}}}><option value="">Brushes</option>{brushes.map((a,i)=><option key={i} value={i}>{a.name}</option>)}</select>}
    <button title="Close and fill the stroke" disabled={['Eraser','Line','Arrow'].includes(tool)} aria-pressed={fill&&!['Eraser','Line','Arrow'].includes(tool)} onClick={()=>solid(!fill)}><PaintBucket/> Auto-fill</button>
   </>}
  </div>
  {vertical71&&<button title="Layer actions and transforms" onClick={e=>{const el=e.currentTarget.nextElementSibling;el.style.left=e.currentTarget.getBoundingClientRect().right+6+'px';el.togglePopover()}}>More</button>}
  <div key={'foot'+vertical71} popover={vertical71?'auto':undefined} className="sc36Foot"><button title="Active layer" onClick={()=>open('Layers')}><Layers/> {current.name}{current.hidden?' · Hidden':''}</button>
   {current.paint&&['Horizontal','Vertical'].map((name,i)=><button key={name} title={'Flip '+name} onClick={()=>{const a=sheet(),c=a.getContext('2d');const b=selection(current.paint);if(!b)return;c.translate(i?0:2*b.x+b.w,i?2*b.y+b.h:0);c.scale(i?1:-1,i?-1:1);c.drawImage(current.paint,0,0);change({paint:a})}}>{i?'↕':'↔'}</button>)}
   {current.paint&&<button title="Remove a flat background connected to corners" onClick={()=>change({paint:pixels37(current.paint,0,0,'erase',color).paint})}>Remove background</button>}
   <span>{tool==='Move'?'Drag layer':tool}</span>
   {message?<button onClick={flush}>{message}</button>:<small>{W} × {H}</small>}
  </div>
  </div><input type="file" accept="image/*" ref={file} hidden onChange={e=>{const f=e.target.files?.[0];if(f)void addArt({name:f.name},f);e.target.value=''}}/>
  {drawer&&<aside className="sc36Drawer" style={{transform:'translate('+offset.x+'px,'+offset.y+'px)'}}>
   <header style={{cursor:'move',touchAction:'none'}} onPointerDown={e=>{if(e.target.closest('button'))return;const el=e.currentTarget,x=e.clientX,y=e.clientY;el.setPointerCapture(e.pointerId);el.onpointermove=ev=>shift({x:Math.min(0,Math.max(290-el.closest('.sc36,.sc36Field').clientWidth,offset.x+ev.clientX-x)),y:Math.max(-40,Math.min(el.closest('.sc36,.sc36Field').clientHeight-100,offset.y+ev.clientY-y))});el.onlostpointercapture=()=>el.onpointermove=null}}><strong>{drawer}</strong><button title="Close" onClick={()=>open('')}><X/></button></header>
   {drawer==='Layers'?<>
    <div><button onClick={()=>insert({...layer('Layer '+(planes.length+1)),group:groupOf(current)})}><Plus/> Add</button>
     <button title="Duplicate layer" onClick={()=>insert({...current,id:crypto.randomUUID(),name:current.name+' copy'})}><Copy/></button>
     <button title="Remove layer" disabled={['Background','Middle ground','Foreground'].includes(current.name)} onClick={()=>repaint(planes.filter(l=>l!==current))}><Trash2/></button>
     <button title="Move layer" onClick={()=>{pick('Move');open('')}}><Move/></button></div>
    {slider('Opacity',current.opacity*100,0,100,v=>change({opacity:v/100}))}
    {[...planes].reverse().map((l,n)=>{
      const i=planes.length-1-n
      return <div className="sc36Layer" draggable onDragStart={e=>e.dataTransfer.setData('layer39',l.id)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const k=planes.findIndex(t=>t.id===e.dataTransfer.getData('layer39'));if(k>=0)reorder(k,i-k)}} key={l.id} data-selected={l===current||multi42.includes(l.id)||undefined}>
       <button title={l.hidden?'Show':'Hide'} onClick={()=>repaint(planes.map(a=>a===l||multi42.includes(l.id)&&multi42.includes(a.id)?{...a,hidden:!l.hidden}:a))}>{l.hidden?<EyeOff/>:<Eye/>}</button>
       <button style={{width:'100%',overflow:'hidden',justifyContent:'start'}} title="Shift or Ctrl to select layers and toggle visibility together · Double-click to rename" onClick={e=>{const a=planes.indexOf(current);multi(e.shiftKey?planes.slice(Math.min(i,a),Math.max(i,a)+1).map(t=>t.id):e.metaKey||e.ctrlKey?[...new Set([...multi42,current.id,l.id])]:[]);choose(l.id);select(true);pick('Move');surface.current?.focus()}} onDoubleClick={()=>{if(['Foreground','Middle ground','Background'].includes(l.name))return;const name=prompt('Layer name',l.name);if(name&&!['Foreground','Middle ground','Background'].includes(l.name))change({name},l)}}>{l.name}</button>
       <button title="Raise layer" disabled={n===0} onClick={()=>reorder(i,1)}><ArrowUp/></button>
       <button title="Lower layer" disabled={i===0} onClick={()=>reorder(i,-1)}><ArrowDown/></button>
      </div>
    })}
    <button title="Show or hide the proxy on this panel" aria-pressed={proxy} onClick={()=>{previewProxy(!proxy);setProxy(!proxy)}}>{proxy?<Eye/>:<EyeOff/>} Background proxy</button>
   </>:<>
    {['Background','Characters','Props','Camera'].map(n=><label key={n}><input type="checkbox" checked={comp.includes(n)} onChange={()=>options(comp.includes(n)?comp.filter(a=>a!==n):[...comp,n])}/>{n}</label>)}
    <button disabled={busy} onClick={()=>{importing.current=compose().finally(()=>{importing.current=null})}}>Place matching artwork</button>
   </>}
  </aside>}
 </div>
}
