'use client'
import {useEffect,useState} from 'react'

export const cardModes=['Beat','Summary','Script','Image','Storyboard','Notes','SceneFlow','Info'] as const
export type CardMode=typeof cardModes[number]
export type CardDisplay={mode:CardMode;layout:'Grid'|'List';columns:number;rows:number;pages:boolean;notes:boolean;hiddenDepartments:string[];artwork:boolean}
const defaults:CardDisplay={mode:'Summary',layout:'Grid',columns:0,rows:0,pages:false,notes:true,hiddenDepartments:[],artwork:true}
const key='cutroom.cards.display.4'
const eventName='cutroom-card-display-change'
const fit=(n:unknown)=>Math.min(8,Math.max(0,Math.floor(Number(n)||0)))
export function cardPreferences():CardDisplay {
  try {
    const old=JSON.parse(localStorage.getItem('cutroom.sceneCardView')||'{}'), grid=JSON.parse(localStorage.getItem('cutroom.cardGrid')||'{}')
    const v=JSON.parse(localStorage.getItem(key)||localStorage.getItem('cutroom.cards.display.3')||localStorage.getItem('cutroom.cards.display.2')||'null')||{mode:old.mode==='Script'?'Script':'Summary',columns:grid.columns,rows:grid.rows,layout:localStorage.getItem('cutroom.cards.arrangement')}
    return {mode:cardModes.includes(v.mode)?v.mode:'Summary',layout:v.layout==='List'?'List':'Grid',columns:fit(v.columns),rows:fit(v.rows),pages:v.pages===true,notes:v.notes!==false,hiddenDepartments:Array.isArray(v.hiddenDepartments)?v.hiddenDepartments.filter((d:unknown)=>typeof d==='string'):[],artwork:v.artwork!==false}
  }catch{return defaults}
}

export function useCardDisplay(){
  const [view,setView]=useState(cardPreferences)
  useEffect(()=>{
    const change=(e:Event)=>setView((e as CustomEvent<CardDisplay>).detail)
    const storage=(e:StorageEvent)=>{if(e.key===key||e.key===null)setView(cardPreferences())}
    window.addEventListener(eventName,change);window.addEventListener('storage',storage)
    return ()=>{window.removeEventListener(eventName,change);window.removeEventListener('storage',storage)}
  },[])
  function update(patch:Partial<CardDisplay>){
    const next={...view,...patch}
    try{localStorage.setItem(key,JSON.stringify(next))}catch{}
    setView(next)
    window.dispatchEvent(new CustomEvent(eventName,{detail:next}))
  }
  return [view,update] as const
}
