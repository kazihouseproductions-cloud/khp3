'use client'
import {useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Ellipsis} from 'lucide-react'
import './productionItemTracking.css'

type Props={label:string;rename:()=>void;duplicate:()=>void;remove:()=>void;removeLabel?:string}
export function ItemRowMenu({label,rename,duplicate,remove,removeLabel}:Props){
  const [point,place]=useState<{left:number;top:number}|null>(null),id=useId()
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null)
  function close(restore=false){place(null);if(restore)trigger.current?.focus({preventScroll:true})}
  useLayoutEffect(()=>{
    if(!point)return
    panel.current?.querySelector('button')?.focus({preventScroll:true})
    const outside=(e:Event)=>{if(!panel.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))close()}
    const resize=()=>close()
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true)
    document.addEventListener('scroll',outside,true);window.addEventListener('resize',resize)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true)
      document.removeEventListener('scroll',outside,true);window.removeEventListener('resize',resize)}
  },[point])
  return <><button ref={trigger} type="button" className="item-row-options" aria-label={'Options for '+label} aria-haspopup="menu" aria-controls={point?id:undefined} aria-expanded={!!point}
    draggable={false} onDragStart={e=>{e.preventDefault();e.stopPropagation()}} onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()}
    onClick={e=>{
      e.stopPropagation()
      if(point){close(true);return}
      const b=e.currentTarget.getBoundingClientRect()
      place({left:Math.max(4,Math.min(b.right-124,window.innerWidth-128)),top:b.bottom+110<=window.innerHeight?b.bottom+2:Math.max(4,b.top-104)})
    }}><Ellipsis size={15} aria-hidden/></button>
    {point&&createPortal(<div ref={panel} className="scene-item-menu" role="menu" aria-label={label+' options'} id={id} style={point}
      onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onKeyDown={e=>{
        e.stopPropagation()
        if(e.key==='Escape'){e.preventDefault();close(true)}
        if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
          e.preventDefault()
          const buttons=Array.from(e.currentTarget.querySelectorAll('button')),selected=buttons.indexOf(document.activeElement as HTMLButtonElement)
          const index=e.key==='Home'?0:e.key==='End'?buttons.length-1:(selected+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length
          buttons[index]?.focus()
        }
      }}>
      <button type="button" role="menuitem" onClick={()=>{close();rename()}}>Rename</button>
      <button type="button" role="menuitem" onClick={()=>{close(true);duplicate()}}>Duplicate</button>
      <button type="button" role="menuitem" title={removeLabel} onClick={()=>{close(true);remove()}}>Remove</button>
    </div>,document.body)}</>
}
