'use client'
import {useLayoutEffect,useRef,useState,type PointerEvent} from 'react'
import type * as Y from 'yjs'
import {ManuscriptRows,ReadingParagraph} from './Paper'
import {screenplayLayout,type Entry} from './sceneLayout'
import {languagePassage,originalLanguage} from './languageVersions'
import {inkRect,domIndex} from './paperSelection'
import {location,takesOf,type Mark} from './coverageData'
import {imagesFor} from './visualAssets'
import {takeShotCode} from './shotTypes'
import {shotLabel,takeName} from './coverageLedger'

type Point={row:number;offset:number;lineStart:number;lineEnd:number;x:number;y:number}
type Ink={id:string;key:string;label:string;x:number;y:number;h:number;first:boolean;color:string}
type Options={previewName:string;moveTake:(id:string,items:Mark[],x:number)=>void;doc:Y.Doc;language:string;sceneFilter:string;focusScene:string;focusRequest:number;readOnly:boolean;pan:boolean;selected:string;marks:Map<string,{takeId:string;mark:Mark}[]>;margin:boolean;onTake:(id:string,anchor:DOMRect,focusNotes?:boolean)=>void;onStroke:(items:Mark[],x:number,point?:{x:number;y:number})=>void}
const palette=['#426bb0','#8f57a0','#2c8370','#ae622d','#8d4e60','#527b3e']
function textOf(doc:Y.Doc,e:Entry,lang:string){return languagePassage(doc,e.id,lang)}
function strokeMarks(rows:{id:string;text:string}[],a:Point,b:Point){
  const tiny=a.row===b.row&&Math.hypot(a.x-b.x,a.y-b.y)<6
  const [first,last]=a.row<b.row||(a.row===b.row&&a.offset<=b.offset)?[a,b]:[b,a]
  const vertical=a.row!==b.row||Math.abs(a.y-b.y)>9
  return rows.slice(first.row,last.row+1).flatMap((r,j)=>{
    const i=first.row+j
    let start=!tiny&&i===first.row?(vertical?first.lineStart:first.offset):0,end=!tiny&&i===last.row?(vertical?last.lineEnd:last.offset):r.text.length
    if(start===end&&first.row===last.row){start=0;end=r.text.length}
    const quote=r.text.slice(start,end)
    return quote.trim()?[{id:r.id,start,quote,whole:start===0&&end===r.text.length}]:[]
  })
}
export function CoverageManuscript({previewName,moveTake,doc,language,sceneFilter,focusScene,focusRequest,readOnly,pan,selected,marks,margin,onTake,onStroke}:Options){
  const host=useRef<HTMLDivElement>(null),gesture=useRef<{pointer:number;first:Point;last:Point;fraction:number}|null>(null)
  const [paint,preview]=useState<Mark[]>([]),[ink,draw]=useState<Ink[]>([])
  const layout=screenplayLayout(doc)
  const pages=layout.pages.map((p,i)=>({label:layout.labels[i],rows:p.filter(r=>{const scene=layout.sceneFor.get('entry' in r?r.entry.id:r.columns[0][0].id);return !!scene&&(!sceneFilter||scene===sceneFilter)})})).filter(p=>p.rows.length)
  const rows=pages.flatMap(p=>p.rows.flatMap(r=>'entry' in r?[r.entry]:r.columns.flat())).map(e=>({id:e.id,text:textOf(doc,e,language)}))
  const indices=new Map(rows.map((r,i)=>[r.id,i])),source=language===originalLanguage(doc)
  useLayoutEffect(()=>{
    const area=host.current;if(!area)return
    let frame=0
    function measure(){
      if(!area)return
      const base=area.getBoundingClientRect(),result:Ink[]=[],store=takesOf(doc),last=new Map<string,Ink>()
      const lanes=new Map<string,number>()
      for(const field of area.querySelectorAll<HTMLElement>('.sp-editable[data-block]')){
        const id=field.dataset.block!,page=field.closest<HTMLElement>('.sp-sheet')!,paper=page.getBoundingClientRect(),pageId=page.dataset.page
        const sets=[...(marks.get(id)||[]),...paint.filter(m=>m.id===id).map(mark=>({takeId:'preview',mark}))]
        for(const {mark,takeId} of sets){
          const t=store.get(takeId),pos=location(mark,field.textContent||'')
          if(pos===null)continue
          const rects=inkRect(field,pos,pos+mark.quote.length);if(!rects.length)continue
          const idx=Number(t?.get('number')||1)-1,key=takeId+'-'+pageId
          const fraction=Number(t?.get('strokeX')??(takeId==='preview'?(anchor.current?.fraction??gesture.current?.fraction):.14+(idx%6)*.025))||.15
          const top=rects[0].top-base.top,bottom=rects.at(-1)!.bottom-base.top,prev=last.get(key)
          const row=indices.get(id)!,previousRow=prev?Number(prev.key.split('/').at(-1)):-5
          if(prev&&row===previousRow+1&&bottom>prev.y){prev.h=bottom-prev.y;prev.key=key+'/'+row;continue}
          const group=String(t?.get('strokeGroup')||takeId)
          if(!lanes.has(group))lanes.set(group,lanes.size)
          const bar={key:key+'/'+row,id:takeId,x:paper.left-base.left+(margin?10+((lanes.get(group)||0)%8)*7:paper.width*fraction),y:top,h:Math.max(8,bottom-top),label:t?'S'+shotLabel(t)+' · '+takeName(t):previewName,first:!prev,color:palette[Math.max(0,t?Number(shotLabel(t))-1:idx)%palette.length]}
          result.push(bar);last.set(key,bar)
        }
      }
      draw(result)
    }
    function queue(){cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)}
    measure();const observer=new ResizeObserver(queue);observer.observe(area)
    for(const page of area.querySelectorAll('.sp-sheet'))observer.observe(page)
    document.fonts?.addEventListener('loadingdone',queue)
    return()=>{observer.disconnect();cancelAnimationFrame(frame);document.fonts?.removeEventListener('loadingdone',queue)}
  },[marks,paint,doc,language,sceneFilter,margin,previewName])
  useLayoutEffect(()=>{
    if(!focusScene||!host.current)return
    const el=host.current.querySelector<HTMLElement>('[data-block="'+CSS.escape(focusScene)+'"]'),scroll=host.current.closest<HTMLElement>('.shoot-scroll')
    if(el&&scroll)scroll.scrollTop+=el.getBoundingClientRect().top-scroll.getBoundingClientRect().top-35
  },[focusScene,focusRequest,sceneFilter])
  function point(x:number,y:number):Point|null{
    const root=host.current;if(!root)return null
    const hit=document.elementFromPoint(x,y),el=hit?.closest<HTMLElement>('[data-block-row]')?.querySelector<HTMLElement>('[data-block]')
    let field=el&&root.contains(el)?el:undefined
    if(!field){
      let distance=Infinity
      for(const f of root.querySelectorAll<HTMLElement>('.sp-editable[data-block]')){
        const b=f.getBoundingClientRect(),dy=Math.max(b.top-y,0,y-b.bottom),dx=Math.max(b.left-x,0,x-b.right),d=dy*10000+dx
        if(d<distance){field=f;distance=d}
      }
    }
    if(!field)return null
    const row=indices.get(field.dataset.block!);if(row===undefined)return null
    const box=field.getBoundingClientRect(),px=Math.max(box.left+1,Math.min(box.right-1,x)),py=Math.max(box.top+1,Math.min(box.bottom-1,y))
    type CaretDocument=Document&{caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;caretRangeFromPoint?:(x:number,y:number)=>Range|null}
    const d=document as CaretDocument
    function at(testX:number,fallback:number){
      const c=d.caretPositionFromPoint?.(testX,py),range=!c?d.caretRangeFromPoint?.(testX,py):null,node=c?.offsetNode??range?.startContainer
      return node&&field!.contains(node)?domIndex(field!,node,c?.offset??range!.startOffset):fallback
    }
    const length=rows[row].text.length,edges=[at(box.left+1,0),at(box.right-1,length)]
    return {row,offset:at(px,y<box.top?0:length),lineStart:Math.min(...edges),lineEnd:Math.max(...edges),x,y}
  }
  const anchor=useRef<{first:Point;fraction:number}|null>(null)
  useLayoutEffect(()=>{anchor.current=null;preview([])},[language,sceneFilter,pan])
  const keyboard=useRef({anchor:0,index:0});
  const coords=useRef({x:0,y:0}),autoscroll=useRef(0)
  useLayoutEffect(()=>()=>{cancelAnimationFrame(autoscroll.current)},[])
  function move(x:number,y:number){
    const g=gesture.current,b=point(x,y);if(!g||!b)return
    g.last=b;preview(strokeMarks(rows,g.first,b))
  }
  function scrolling(){
    if(!gesture.current)return
    const surface=host.current?.closest<HTMLElement>('.shoot-scroll');if(!surface)return
    const b=surface.getBoundingClientRect(),{x,y}=coords.current
    const speed=y<b.top+35?-Math.min(18,(b.top+35-y)/3):y>b.bottom-35?Math.min(18,(y-b.bottom+35)/3):0
    if(speed){surface.scrollTop+=speed;move(x,Math.max(b.top+1,Math.min(b.bottom-1,y)))}
    autoscroll.current=requestAnimationFrame(scrolling)
  }
  function start(e:PointerEvent<HTMLDivElement>){
    if(readOnly||pan||e.button!==0||gesture.current||(e.target as Element).closest('button'))return
    const page=(e.target as Element).closest('.sp-sheet');if(!page)return
    const a=point(e.clientX,e.clientY);if(!a)return
    e.preventDefault();const box=page.getBoundingClientRect()
    gesture.current={pointer:e.pointerId,first:a,last:a,fraction:Math.max(.04,Math.min(.96,(a.x-box.left)/box.width))}
    coords.current={x:a.x,y:a.y};e.currentTarget.setPointerCapture(e.pointerId);preview(strokeMarks(rows,a,a));autoscroll.current=requestAnimationFrame(scrolling)
  }
  function end(e:PointerEvent<HTMLDivElement>,cancel=false){
    const g=gesture.current;if(!g||g.pointer!==e.pointerId)return
    cancelAnimationFrame(autoscroll.current);gesture.current=null;preview([])
    if(cancel||readOnly)return
    const b=point(e.clientX,e.clientY)||g.last,pending=anchor.current
    if(!pending&&Math.hypot(g.first.x-b.x,g.first.y-b.y)<6){
      anchor.current={first:g.first,fraction:g.fraction};preview(strokeMarks(rows,g.first,g.first));return
    }
    anchor.current=null
    onStroke(strokeMarks(rows,pending?.first||g.first,b),pending?.fraction??g.fraction,{x:e.clientX,y:e.clientY})
  }
  function paragraph(entry:Entry){
    return source?<ReadingParagraph key={entry.id} entry={entry}/>:<div key={entry.id} className={'sp-paragraph sp-'+entry.type.toLowerCase().replace(/[^a-z]/g,'')} data-block-row={entry.id}>{entry.number&&<span className="sp-scene-number">{entry.number}</span>}<div className="sp-editable" lang={language} data-block={entry.id}>{textOf(doc,entry,language)}</div></div>
  }
  function takeDrag(e:PointerEvent<HTMLButtonElement>,bar:Ink,part:'top'|'bottom'|'move'){
    if(readOnly||e.button!==0)return
    const element=e.currentTarget,node=element.closest<HTMLElement>('.shoot-bar')!
    const t=takesOf(doc).get(bar.id)
    const base=host.current?.getBoundingClientRect()
    if(!t||!base)return
    const matching=rows.flatMap((r,i)=>layout.sceneFor.get(r.id)===t.get('sceneId')?[i]:[])
    const marked=matching.filter(i=>marks.get(rows[i].id)?.some(m=>m.takeId===bar.id))
    if(!marked.length)return
    const startRow=marked[0],endRow=marked.at(-1)!,sx=e.clientX,sy=e.clientY
    const page=Array.from(host.current!.querySelectorAll('.sp-sheet')).find(el=>{const r=el.getBoundingClientRect();return base.top+bar.y>=r.top&&base.top+bar.y<=r.bottom})
    const width=page?.getBoundingClientRect().width||780
    const origin=Number(t.get('strokeX')||.14)
    const original=marked.flatMap(i=>marks.get(rows[i].id)!.filter(m=>m.takeId===bar.id).map(m=>m.mark))
    e.stopPropagation();e.preventDefault();anchor.current=null;preview([])
    element.setPointerCapture(e.pointerId)
    let moved=false
    function drag(event:globalThis.PointerEvent){
      const dx=event.clientX-sx,dy=event.clientY-sy
      if(!moved&&Math.hypot(dx,dy)<4)return
      moved=true
      node.style.zIndex='9'
      if(part==='move')node.style.transform='translate('+(margin?0:dx)+'px,'+dy+'px)'
      else {
        const delta=part==='top'?Math.min(bar.h-8,dy):Math.max(8-bar.h,dy)
        node.style.top=bar.y+(part==='top'?delta:0)+'px'
        node.style.height=bar.h+(part==='top'?-delta:delta)+'px'
      }
    }
    function end(event:globalThis.PointerEvent){
      element.removeEventListener('pointermove',drag);element.removeEventListener('lostpointercapture',end);element.removeEventListener('pointerup',end)
      node.style.transform='';node.style.zIndex='';node.style.top=bar.y+'px';node.style.height=bar.h+'px'
      if(!moved||event.type!=='pointerup')return
      element.dataset.moved='yes'
      const x=part==='move'&&!margin?Math.max(.04,Math.min(.96,origin+(event.clientX-sx)/width)):origin
      const hit=point(event.clientX,event.clientY),initial=point(sx,sy)
      let a=startRow,b=endRow
      if(hit){
        const row=Math.min(matching.at(-1)!,Math.max(matching[0],hit.row))
        if(part==='top')a=Math.min(row,b)
        else if(part==='bottom')b=Math.max(row,a)
        else if(initial&&Math.abs(event.clientY-sy)>7){
          const delta=Math.min(matching.at(-1)!-b,Math.max(matching[0]-a,row-initial.row))
          a+=delta;b+=delta
        }
      }
      const items=a===startRow&&b===endRow?original:rows.slice(a,b+1).flatMap((r,i)=>{
        if(!r.text.trim())return []
        if(part==='top'&&a+i===endRow||part==='bottom'&&a+i===startRow)return original.filter(m=>m.id===r.id)
        return [{id:r.id,start:0,quote:r.text,whole:true}]
      })
      moveTake(bar.id,items,x)
    }
    element.addEventListener('pointermove',drag);element.addEventListener('pointerup',end);element.addEventListener('lostpointercapture',end)
  }
  const preceding=new Map<string,Ink>()
  return <div ref={host} className="coverage-manuscript" data-draw={!pan&&!readOnly} tabIndex={0} role="region" aria-label="Coverage manuscript" title="Arrow keys select a passage. Hold Shift to extend, then press Enter to mark."
    onKeyDown={e=>{
      if(readOnly||pan||e.target!==e.currentTarget||!rows.length)return
      const state=keyboard.current
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();state.index=Math.max(0,Math.min(rows.length-1,state.index+(e.key==='ArrowUp'?-1:1)));if(!e.shiftKey)state.anchor=state.index
      }else if(e.key!=='Enter'&&e.key!=='Escape')return
      if(e.key==='Escape'){anchor.current=null;preview([]);return}
      const passages=rows.slice(Math.min(state.anchor,state.index),Math.max(state.anchor,state.index)+1).filter(r=>r.text.trim()).map(r=>({id:r.id,start:0,quote:r.text,whole:true}))
      if(e.key==='Enter'){e.preventDefault();onStroke(passages,.16);preview([])}
      else{preview(passages);e.currentTarget.querySelector('[data-block="'+CSS.escape(rows[state.index].id)+'"]')?.scrollIntoView({block:'nearest'})}
    }} onPointerDown={start}
    onPointerMove={e=>{if(gesture.current?.pointer===e.pointerId){coords.current={x:e.clientX,y:e.clientY};move(e.clientX,e.clientY)}else if(anchor.current){const b=point(e.clientX,e.clientY);if(b)preview(strokeMarks(rows,anchor.current.first,b))}}}
    onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
    {pages.map(p=><section key={p.label} className="sp-sheet" data-page={p.label} aria-label={'Screenplay page '+p.label}><span className="sp-page-number">{p.label}.</span><div className="sp-manuscript"><ManuscriptRows rows={p.rows} paragraph={paragraph}/></div></section>)}
    <div className="shoot-ink">{ink.map(bar=>{
      const photo=bar.first?imagesFor(doc,'Take:'+bar.id)[0]:undefined
      const take=takesOf(doc).get(bar.id),group=take?.get('strokeGroup')
      const chain=String(group||bar.id),previous=preceding.get(chain);preceding.set(chain,bar)
      const from=previous?previous.y+previous.h:0
      return <div key={bar.key}>
        {previous&&from<bar.y&&<svg aria-hidden="true" style={{position:'absolute',left:Math.min(previous.x,bar.x),top:from,overflow:'visible'}} width={Math.max(1,Math.abs(bar.x-previous.x))} height={bar.y-from}><line x1={Math.max(0,previous.x-bar.x)} x2={Math.max(0,bar.x-previous.x)} y1={0} y2={bar.y-from} stroke={bar.color} strokeWidth="2"/></svg>}
        <div className={'shoot-bar'+(bar.id===selected?' active':'')} style={{left:bar.x,top:bar.y,height:bar.h,borderColor:bar.color}}>
        {take&&<><button className="shoot-hit" onPointerDown={e=>takeDrag(e,bar,'move')} onDoubleClick={e=>onTake(bar.id,new DOMRect(e.clientX,e.clientY,1,1),true)} aria-label={'Edit '+bar.label+' mark'} onClick={e=>{if(e.currentTarget.dataset.moved){delete e.currentTarget.dataset.moved;return}const r=e.currentTarget.getBoundingClientRect();onTake(bar.id,new DOMRect(r.left,e.detail?e.clientY:r.top,r.width,1))}}/>{bar.first&&<button className="shoot-badge" onPointerDown={e=>takeDrag(e,bar,'move')} onDoubleClick={e=>onTake(bar.id,e.currentTarget.getBoundingClientRect(),true)} title={bar.label+' details'} onClick={e=>{if(e.currentTarget.dataset.moved){delete e.currentTarget.dataset.moved;return}onTake(bar.id,e.currentTarget.getBoundingClientRect())}} style={{background:bar.color}}>{photo&&<img src={photo.src} alt="Continuity"/>}<strong>{bar.label}</strong><span>{[takeShotCode(take),take.get('rating')==='Unrated'?'':String(take.get('rating')||'')].filter(Boolean).join(' · ')}</span></button>}{!readOnly&&(['top','bottom'] as const).map(side=><button key={side} aria-label={'Adjust '+side+' of '+bar.label} className={'cvGrip '+side} style={{background:bar.color}} onPointerDown={e=>takeDrag(e,bar,side)}/>)}</>}
        {!take&&bar.id==='preview'&&bar.first&&<span className="cvPreview" style={{background:bar.color}}>{bar.label}</span>}
        </div></div>
    })}</div>
  </div>
}
