'use client'
import {useContext,useEffect,useId,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {Link2,X} from 'lucide-react'
import {WriterContext} from './RevisionSwitch'
import {artworkBindings,unlinkArtwork} from './artworkBindings'
import {captureArtworkRanges,currentArtworkRanges,feedbackCopy,linkArtworkToItem,linkArtworkToPassage} from './artworkTargets'
import {selectedTargets,atPoint} from './PassageActions'
import {activeDepartments,departmentName} from './departments'
import {attachFeedbackImage,feedbackThreads} from './feedback'
import {visualInventory,type ImageRef} from './visualAssets'
import {presentationName} from './assetNames'
import type {AssetAnchor} from './assets'
import './artworkBindings.css'

type Point={x:number;y:number}
type Route='menu'|'department'|'pick'|''
const ownerSelector='[data-art-item]'
const formSelector='[data-feedback-drop]'
const fieldSelector='.sp-editable[data-block]'
function owns(doc:Y.Doc,field:Element){return field.closest('.sp-paper-host')?.getAttribute('data-art-document')===doc.guid}

export function ArtworkBindingHandle({doc,image,scene='',label=false,messageLink}:{doc:Y.Doc;image:ImageRef;scene?:string;label?:boolean;messageLink?:{search:()=>void;item:(key:string)=>boolean;passage:(anchors:AssetAnchor[])=>boolean}}){
  const writer=useContext(WriterContext),uid=useId(),button=useRef<HTMLButtonElement>(null)
  const [route,setRoute]=useState<Route>(''),[line,draw]=useState<{from:Point;to:Point}|null>(null),[flash,notify]=useState('')
  const [anchors,capture]=useState<AssetAnchor[]>([]),[name,rename]=useState(''),[category,chooseCategory]=useState('')
  const [target,chooseTarget]=useState('')
  const held=useRef<{id:number;origin:Point;selection:AssetAnchor[];moved:boolean}|null>(null)
  const suppress=useRef(false),selection=useRef<AssetAnchor[]>([]),focus=useRef<HTMLElement|null>(null)
  const dialog=useRef<HTMLDialogElement>(null),glow=useRef<HTMLElement|null>(null)
  const original=(image.legacy||image.preset||doc.getMap('referenceGallery').has(image.id)||doc.getMap('dreamReferences').has(image.id))&&image.owner!=='feedback'
  useEffect(()=>{if(!flash)return;const timer=setTimeout(()=>notify(''),2600);return()=>clearTimeout(timer)},[flash])
  useEffect(()=>()=>{glow.current?.removeAttribute('data-art-target')},[])
  useEffect(()=>{
    if(route!=='menu'&&route!=='department')return
    const el=dialog.current
    if(el&&!el.open)el.showModal?.()
  },[route])
  function highlight(el:HTMLElement|null){if(glow.current!==el){glow.current?.removeAttribute('data-art-target');glow.current=el;el?.setAttribute('data-art-target','true')}}
  function selected(){
    const node=window.getSelection?.()?.anchorNode,el=node?.nodeType===1?node as Element:node?.parentElement
    return el&&owns(doc,el)?captureArtworkRanges(doc,selectedTargets(doc).filter(t=>t.end>t.start)):[]
  }
  function finish(message=''){highlight(null);setRoute('');chooseTarget('');if(message)notify(message)}
  function passage(ranges:AssetAnchor[]){
    if(!ranges.length){notify('Select a word or passage in the screenplay.');return}
    try{
      if(linkArtworkToPassage(doc,image.id,ranges)){finish('Artwork linked');return}
      const text=currentArtworkRanges(doc,ranges).map(r=>r.text).join(' ').trim()
      capture(ranges);rename(text.slice(0,120));chooseCategory('');setRoute('department')
    }catch(e){finish((e as Error).message)}
  }
  function drop(el:Element|null,p:Point,saved:AssetAnchor[]){
    if(!el){finish();return}
    const comment=el.closest<HTMLElement>(formSelector)
    if(comment){
      const event=new CustomEvent('cutroom-bind-image',{bubbles:true,cancelable:true,detail:{doc,image}})
      if(!comment.dispatchEvent(event)){finish('Image attached');return}
      finish('Choose an open comment you can edit.');return
    }
    const owner=el.closest<HTMLElement>(ownerSelector)
    if(owner?.dataset.artDoc===doc.guid&&owner.dataset.artItem){
      try{if(messageLink){if(!messageLink.item(owner.dataset.artItem))throw Error('This item is unavailable.')}else linkArtworkToItem(doc,image.id,owner.dataset.artItem,scene);finish('Artwork linked')}catch(e){finish((e as Error).message)}
      return
    }
    const field=el.closest<HTMLElement>(fieldSelector)
    if(!field||!owns(doc,field)){finish('Choose a word, item or comment in this script.');return}
    const index=atPoint(field,p.x,p.y),spans=currentArtworkRanges(doc,saved)
    const useSaved=index!==undefined&&spans.some(s=>s.blockId===field.dataset.block&&s.start<=index&&s.end>=index)
    const anchors=useSaved?saved:captureArtworkRanges(doc,selectedTargets(doc,{el:field,...p},true))
    if(messageLink){finish(messageLink.passage(anchors)?'Passage linked':'Choose a passage in this script.');return}
    passage(anchors)
  }
  useEffect(()=>{
    const el=button.current
    if(!el)return
    function outside(event:Event){
      const {target,x,y}=(event as CustomEvent<{target:Element;x:number;y:number}>).detail
      event.preventDefault()
      drop(target,{x,y},selected())
    }
    el.addEventListener('cutroom-link-outside-board',outside)
    return()=>el.removeEventListener('cutroom-link-outside-board',outside)
  },[doc,image,scene])
  useEffect(()=>{
    if(route!=='pick')return
    function choose(e:PointerEvent){
      const el=e.target instanceof Element?e.target:null
      if(!el?.closest(fieldSelector+','+formSelector+','+ownerSelector))return
      e.preventDefault();e.stopPropagation()
      drop(el,{x:e.clientX,y:e.clientY},selected())
    }
    function cancel(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();finish()}}
    document.addEventListener('pointerup',choose,true);document.addEventListener('keydown',cancel,true)
    return()=>{document.removeEventListener('pointerup',choose,true);document.removeEventListener('keydown',cancel,true)}
  },[route,doc,image.id])
  function resetDrag(){
    held.current=null;suppress.current=true;draw(null);highlight(null)
  }
  useEffect(()=>{
    function cancel(e:KeyboardEvent){
      if(e.key!=='Escape'||!held.current)return
      e.preventDefault();e.stopPropagation()
      const id=held.current.id
      resetDrag()
      if(button.current?.hasPointerCapture?.(id))button.current.releasePointerCapture(id)
    }
    window.addEventListener('keydown',cancel,true)
    window.addEventListener('blur',resetDrag)
    return()=>{window.removeEventListener('keydown',cancel,true);window.removeEventListener('blur',resetDrag)}
  },[doc,image.id])
  if(!original&&!messageLink)return null
  function start(e:ReactPointerEvent<HTMLButtonElement>){
    if(e.button!==0||held.current)return
    e.preventDefault();e.stopPropagation();selection.current=selected();suppress.current=false
    const origin={x:e.clientX,y:e.clientY}
    held.current={id:e.pointerId,origin,selection:selection.current,moved:false}
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function move(e:ReactPointerEvent<HTMLButtonElement>){
    const g=held.current;if(!g||g.id!==e.pointerId)return
    e.stopPropagation()
    if(!g.moved&&Math.hypot(e.clientX-g.origin.x,e.clientY-g.origin.y)<4)return
    g.moved=true
    const p={x:e.clientX,y:e.clientY},el=document.elementFromPoint(p.x,p.y)
    highlight(el?.closest<HTMLElement>(formSelector+','+ownerSelector+','+fieldSelector)||null)
    draw({from:g.origin,to:p})
  }
  function end(e:ReactPointerEvent<HTMLButtonElement>){
    const g=held.current;if(!g||g.id!==e.pointerId)return
    held.current=null;suppress.current=g.moved;draw(null);highlight(null)
    if(g.moved){e.preventDefault();e.stopPropagation();drop(document.elementFromPoint(e.clientX,e.clientY),{x:e.clientX,y:e.clientY},g.selection)}
  }
  function menu(){
    if(suppress.current){suppress.current=false;return}
    if(messageLink){messageLink.search();return}
    capture(selection.current.length?selection.current:selected());selection.current=[];chooseTarget('');setRoute('menu')
    focus.current=document.activeElement as HTMLElement
  }
  function commit(){
    try{
      if(route==='department'){if(!category||!name.trim())return;linkArtworkToPassage(doc,image.id,anchors,{category,label:name});finish('Artwork linked');return}
      if(target.startsWith('comment:')){
        const id=target.slice(8)
        if(!attachFeedbackImage(doc,id,id,feedbackCopy(image),writer))throw Error('This comment is no longer open.')
      }else if(target){linkArtworkToItem(doc,image.id,target,scene)}else return
      finish(target.startsWith('comment:')?'Image attached':'Artwork linked')
    }catch(e){notify((e as Error).message)}
  }
  const modal=route==='menu'||route==='department',items=modal?visualInventory(doc).items:null
  const bindings=route==='menu'?[...artworkBindings(doc)].filter(([,b])=>b.imageId===image.id):[]
  const threads=route==='menu'?feedbackThreads(doc).filter(note=>!note.resolved):[]
  const linked=route==='menu'?currentArtworkRanges(doc,anchors):[]
  return <><button ref={button} type="button" data-board-control="" data-linking={!!line||undefined} className={'art-binding-handle'+(messageLink?' message-pin':label?' labeled':' board-hover-action')} aria-label={'Link '+image.name+' to text, an item or a comment'} title={messageLink?'Drag to a word, item or comment. Click to search.':'Drag to a word, tag or comment · click for link options'}
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onLostPointerCapture={()=>{if(held.current){held.current=null;draw(null);highlight(null)}}}
    onPointerCancel={resetDrag} onDragStart={e=>{e.preventDefault();e.stopPropagation()}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')suppress.current=false}} onClick={e=>{e.stopPropagation();menu()}}><Link2 size={14}/>{label?'Link artwork':null}</button>
    {line&&createPortal(<svg className="art-binding-wire" aria-hidden><line x1={line.from.x} y1={line.from.y} x2={line.to.x} y2={line.to.y}/><circle cx={line.to.x} cy={line.to.y} r="4"/></svg>,document.body)}
    {(flash||route==='pick')&&createPortal(<div className="art-binding-status" role="status">{route==='pick'?<>Select a passage or click a tag or comment. <button type="button" onClick={()=>finish()}>Cancel</button></>:flash}</div>,document.body)}
    {modal&&createPortal(<dialog ref={dialog} className="art-binding-dialog" aria-labelledby={uid} onCancel={e=>{e.preventDefault();finish()}} onClose={()=>{setRoute('');focus.current?.focus?.({preventScroll:true})}}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}><form onSubmit={e=>{e.preventDefault();e.stopPropagation();commit()}}>
      <header><h3 id={uid}>{route==='department'?'Tag this passage':'Link artwork'}</h3><button type="button" aria-label="Close artwork links" onClick={()=>finish()}><X size={16}/></button></header>
      {route==='department'?<><label>Item name<input value={name} maxLength={120} onChange={e=>rename(e.target.value)} autoFocus required/></label><label>Department<select value={category} onChange={e=>chooseCategory(e.target.value)} required><option value="">Choose department…</option>{activeDepartments(doc).map(c=><option key={c} value={c}>{departmentName(doc,c)}</option>)}</select></label></>:
      <>{linked.length>0&&<button type="button" className="art-selection-link" onClick={()=>passage(anchors)}>Link selected passage</button>}
        {!button.current?.closest('.art-viewer')&&document.querySelector('.sp-paper-host[data-editable=true]')&&<button type="button" className="art-selection-link" onClick={()=>setRoute('pick')}>Choose on screenplay</button>}
        <label>Item or comment<select aria-label="Link destination" value={target} onChange={e=>chooseTarget(e.target.value)}><option value="">Choose…</option>
          {activeDepartments(doc).map(c=>{const options=[...items!.values()].filter(a=>a.category===c).sort((a,b)=>a.name.localeCompare(b.name));return options.length?<optgroup key={c} label={departmentName(doc,c)}>{options.map(a=><option key={a.key} value={a.key}>{presentationName(a.name)}</option>)}</optgroup>:null})}
          {threads.length>0&&<optgroup label="Comments">{threads.map(t=><option key={t.id} value={'comment:'+t.id}>{t.author} · {t.body.trim().slice(0,75)||'Image comment'}</option>)}</optgroup>}
        </select></label>
        {bindings.length>0&&<ul aria-label="Artwork links">{bindings.map(([id,b])=><li key={id}><span>{presentationName(items!.get(b.owner)?.name||b.anchors[0]?.quote||'Item')}</span><button type="button" aria-label="Remove artwork link" onClick={()=>{unlinkArtwork(doc,id,image.sourceOwner||image.owner);notify('Link removed')}}><X size={13}/></button></li>)}</ul>}</>}
      <footer><button type="submit" disabled={route==='department'?(!category||!name.trim()):!target}>{route==='department'?'Tag and link':'Link'}</button></footer>
    </form></dialog>,document.body)}</>
}

