'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
type Tag={label:string;icon:string;color:string}
export function TakeTags({doc,id,readOnly}:{doc:Y.Doc;id:string;readOnly:boolean}){
 const presets=doc.getMap<Tag>('takeTagPresets'),applied=doc.getMap<boolean>('takeTags'),[editing,edit]=useState(false)
 const [label,setLabel]=useState(''),[icon,setIcon]=useState(''),[color,setColor]=useState('#8a9eb3')
 const key=(s:string)=>JSON.stringify([id,s])
 return <span className="take-tags">{[...presets].map(([k,t])=>(!readOnly||applied.has(key(k)))&&<button key={k} title={t.label} disabled={readOnly} aria-pressed={applied.has(key(k))} style={{background:applied.has(key(k))?t.color:undefined}} onClick={()=>applied.has(key(k))?applied.delete(key(k)):applied.set(key(k),true)}>{t.icon} {t.label}</button>)}{!readOnly&&<button aria-label="Create preset tag" onClick={()=>edit(!editing)}>+ Tag</button>}{editing&&<span><input placeholder="Tag" aria-label="Tag label" value={label} onChange={e=>setLabel(e.target.value)}/><input placeholder="Icon" aria-label="Tag icon" value={icon} onChange={e=>setIcon(e.target.value)}/><input type="color" value={color} onChange={e=>setColor(e.target.value)}/><button disabled={!label.trim()} onClick={()=>{const k=label.trim().toLowerCase();presets.set(k,{label:label.trim(),color,icon});applied.set(key(k),true);edit(false);setLabel('')}}>Apply</button></span>}</span>
}
