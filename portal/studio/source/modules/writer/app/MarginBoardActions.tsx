'use client'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Ellipsis,RotateCcw} from 'lucide-react'

type Removed={key:string;name:string}
type Props={scene:string;label:string;snap:boolean;toggleSnap:()=>void;count:number;removed:Removed[];undoCount:number;clear:()=>void;restore:(keys:string[])=>void;undo:()=>void}

export function MarginBoardActions({scene,label,snap,toggleSnap,count,removed,undoCount,clear,restore,undo}:Props){
  const [open,show]=useState(false),[at,setAt]=useState({left:0,top:0})
  const button=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null)
  function close(){show(false);button.current?.focus({preventScroll:true})}
  useEffect(()=>{show(false)},[scene])
  useLayoutEffect(()=>{
    if(!open||!button.current)return
    function place(){
      const box=button.current?.getBoundingClientRect()
      if(!box)return
      const width=document.documentElement.clientWidth||window.innerWidth||244,height=window.innerHeight||600
      const right=Number.isFinite(box.right)?box.right:244,bottom=Number.isFinite(box.bottom)?box.bottom:0
      const popHeight=panel.current?.offsetHeight||0
      const top=bottom+popHeight+8>height&&box.top>popHeight+8?box.top-popHeight-4:bottom+4
      setAt({left:Math.max(6,Math.min(right-238,width-244)),top:Math.max(4,top)})
    }
    place()
    const outside=(event:globalThis.PointerEvent)=>{const node=event.target as Node
      if(!panel.current?.contains(node)&&!button.current?.contains(node))show(false)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}}
    const tabOut=(event:FocusEvent)=>{const node=event.target as Node
      if(!panel.current?.contains(node)&&!button.current?.contains(node))show(false)}
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);document.addEventListener('focusin',tabOut)
    window.addEventListener('resize',place);window.addEventListener('scroll',place,true)
    panel.current?.querySelector<HTMLElement>('button:not(:disabled),summary')?.focus({preventScroll:true})
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);document.removeEventListener('focusin',tabOut);window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)}
  },[open])
  return <div className="margin-board-actions" data-board-control="">
    <button type="button" className="margin-board-more" ref={button} aria-haspopup="dialog" aria-expanded={open}
      aria-label="Scene moodboard actions" title="Scene moodboard actions" onClick={()=>show(v=>!v)}><Ellipsis size={16}/></button>
    {undoCount>0&&<span className="margin-board-receipt" role="status">{undoCount} removed <button type="button" onClick={undo} aria-label="Undo board removal"><RotateCcw size={12}/>Undo</button></span>}
    {open&&createPortal(<div className="margin-board-popover" role="dialog" aria-label="Scene moodboard actions" ref={panel} style={at}>
      <div className="margin-board-scene">{label}</div>
      <button type="button" disabled={!count} onClick={()=>{clear();close()}}>Clear this scene’s board</button>
      {removed.length>0&&<><button type="button" onClick={()=>{restore(removed.map(r=>r.key));close()}}>Restore all removed cards ({removed.length})</button>
        <details><summary>Removed cards</summary>{removed.map(card=><button type="button" key={card.key} title={'Restore '+card.name}
          aria-label={'Restore '+card.name} onClick={()=>restore([card.key])}><RotateCcw size={13}/>{card.name}</button>)}</details></>}
      <button type="button" aria-pressed={snap} className="margin-snap-option" onClick={toggleSnap}>Snap artwork to guides <span>{snap?'On':'Off'}</span></button>
    </div>,document.body)}
  </div>
}
