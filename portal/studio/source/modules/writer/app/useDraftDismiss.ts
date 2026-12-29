import {useEffect,useRef} from 'react'

// Only temporary editors register. Cancel the draft before focus moves to the next control.
export function useDraftDismiss<T extends HTMLElement>(active:boolean,cancel:()=>void){
  const ref=useRef<T>(null),latest=useRef(cancel)
  latest.current=cancel
  useEffect(()=>{
    if(!active)return
    function outside(event:PointerEvent){
      const host=ref.current,path=event.composedPath()
      if(!host||path.includes(host))return
      for(const control of host.querySelectorAll('[aria-controls]')){
        const panel=document.getElementById(control.getAttribute('aria-controls')||'')
        if(panel&&path.includes(panel))return
      }
      latest.current()
    }
    function escape(event:KeyboardEvent){if(event.key==='Escape'&&ref.current?.contains(event.target as Node))latest.current()}
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape)}
  },[active])
  return ref
}
