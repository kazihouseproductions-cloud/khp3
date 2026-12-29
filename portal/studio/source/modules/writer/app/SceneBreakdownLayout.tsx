'use client'
import {useSyncExternalStore} from 'react'
import {Columns2,Rows3} from 'lucide-react'
import './sceneBreakdownLayout.css'

export type BreakdownLayout='list'|'columns'
const eventName='cutroom:scene-breakdown-layout'
const defaultKey='cutroom.sceneBreakdown.layout'
const subscribe=(changed:()=>void)=>{
  window.addEventListener(eventName,changed)
  window.addEventListener('storage',changed)
  return ()=>{window.removeEventListener(eventName,changed);window.removeEventListener('storage',changed)}
}
const session=new Map<string,BreakdownLayout>()
function stored(key:string){
  if(session.has(key))return session.get(key)
  try{return localStorage.getItem(key)}catch{return undefined}
}

/** New inspectors inherit the most recent choice. Each saved scope keeps its own layout. */
export function useBreakdownLayout(scope:string):[BreakdownLayout,(mode:BreakdownLayout)=>void]{
  const key=defaultKey+'.'+scope
  const value=useSyncExternalStore(subscribe,()=>((stored(key)||stored(defaultKey))==='columns'?'columns':'list'),()=>'list' as BreakdownLayout)
  function choose(next:BreakdownLayout){
    for(const name of [key,defaultKey]){
      try{localStorage.setItem(name,next);session.delete(name)}catch{session.set(name,next)}
    }
    window.dispatchEvent(new Event(eventName))
  }
  return [value,choose]
}
export function BreakdownLayoutControl({value,onChange,label='Scene breakdown layout'}:{value:BreakdownLayout;onChange:(next:BreakdownLayout)=>void;label?:string}){
  return <div className="breakdown-layout-control" role="group" aria-label={label}>
    {([{mode:'list',label:'List',Icon:Rows3},{mode:'columns',label:'Side by side',Icon:Columns2}] as const).map(({mode,label,Icon})=>
      <button type="button" key={mode} title={label} aria-label={label} aria-pressed={mode===value} onClick={()=>onChange(mode)}>
        <Icon size={15} aria-hidden/>
      </button>)}
  </div>
}
