'use client'
import {useLayoutEffect,useRef,type ReactNode} from 'react'

// Anchor the viewport to the latest message until the reader scrolls into history.
export function RecentMessages({children,label='Message history'}:{children:ReactNode;label?:string}){
  const host=useRef<HTMLDivElement>(null),content=useRef<HTMLDivElement>(null),follow=useRef(true)
  useLayoutEffect(()=>{
    const box=host.current,list=content.current
    if(!box||!list)return
    const resize=new ResizeObserver(measure)
    function measure(){
      const last=list!.lastElementChild
      if(!last)return
      box!.style.setProperty('--latest-message-height',Math.ceil(last.getBoundingClientRect().height)+'px')
      if(follow.current)box!.scrollTop=box!.scrollHeight
    }
    function watch(){resize.disconnect();resize.observe(list!);if(list!.lastElementChild)resize.observe(list!.lastElementChild);measure()}
    watch();const observer=new MutationObserver(watch);observer.observe(list,{childList:true})
    return()=>{resize.disconnect();observer.disconnect()}
  },[])
  return <div ref={host} className="recent-messages" tabIndex={0} role="region" aria-label={label}
    onScroll={e=>{const box=e.currentTarget;follow.current=box.scrollHeight-box.clientHeight-box.scrollTop<5}}><div ref={content}>{children}</div></div>
}
