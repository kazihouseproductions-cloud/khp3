'use client'
import {useEffect,useReducer} from 'react'
import type * as Y from 'yjs'
import {takesOf,marksOf,ratings} from './coverageData'
import {screenplayLayout} from './sceneLayout'
import {shotLabel} from './coverageLedger'
import {shotTypes} from './shotTypes'
import {buildReportWorkbook,downloadReport} from './reportWorkbook'
import {TakePhoto} from './TakePhoto'
import {TakeTags} from './TakeTags'
import './shootingCoverage.css'
export const shootingTakesDocument='@shooting-takes'
export function ShootingTakesLog({doc,open,readOnly=true,scriptId}:{doc:Y.Doc;scriptId?:string;readOnly?:boolean;open?:(scene:string,id:string,lang:string)=>void}){
 const [,refresh]=useReducer(n=>n+1,0)
 useEffect(()=>{doc.on('update',refresh);return()=>{doc.off('update',refresh)}},[doc])
 const scenes=screenplayLayout(doc).scenes,all=[...takesOf(doc)].filter(([,t])=>!scriptId||(t.get('scriptId')||'main')===scriptId),setups=doc.getMap<string>('shotSetups')
 const cols=['Scene','Language','Shot','Take','Name','Camera','Rating','Description','Notes','File','Tags','Passage']
 function values(id:string,t:Y.Map<unknown>){
   const sid=String(t.get('sceneId')),idx=scenes.findIndex(s=>s.id===sid),lang=String(t.get('language')||''),shot=shotLabel(t)
   const tags=[...doc.getMap<{label:string}>('takeTagPresets')].filter(([k])=>doc.getMap('takeTags').has(JSON.stringify([id,k]))).map(([,v])=>v.label)
   return [scenes[idx]?.number||String(idx>=0?idx+1:'Removed'),lang,shot,String(t.get('number')||1),String(t.get('name')||''),String(t.get('camera')??setups.get(JSON.stringify([sid,lang,Number(shot)]))??''),String(t.get('rating')||'Unrated'),...['description','note','filename'].map(k=>String(t.get(k)||'')),tags.join(', '),[...marksOf(t).values()].map(m=>m.quote).join(' ')]
 }
 const rank=(t:Y.Map<unknown>)=>scenes.findIndex(s=>s.id===t.get('sceneId'))
 all.sort(([,a],[,b])=>rank(a)-rank(b)||Number(shotLabel(a))-Number(shotLabel(b))||Number(a.get('number'))-Number(b.get('number')))
 return <article className="take-sheet"><header><h2>Shooting takes</h2><button onClick={()=>downloadReport('Shooting takes.xlsx',buildReportWorkbook([{name:'Shooting takes',columns:cols,rows:all.map(([id,t])=>values(id,t))}]),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>Download .xlsx</button></header><div><table><thead><tr><th>Photo</th>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{all.map(([id,t])=>{const row=values(id,t),sid=String(t.get('sceneId')),lang=row[1]
 function renumber(col:number,value:string){const n=Number(value),shot=col===2?n:Number(row[2]),num=col===3?n:Number(row[3]);if(!Number.isSafeInteger(n)||n<1||all.some(([k,o])=>k!==id&&o.get('sceneId')===sid&&o.get('language')===lang&&Number(shotLabel(o))===shot&&Number(o.get('number'))===num))return false;t.set(col===2?'shot':'number',n);return true}
 return <tr key={id}><td><TakePhoto {...{doc,id,readOnly}}/></td>{row.map((v,i)=><td key={i}>{i===0&&open?<button onClick={()=>open(sid,id,lang)}>{v}</button>:i===2||i===3?<input key={v} aria-label={cols[i]} type="number" min="1" readOnly={readOnly} defaultValue={v} onBlur={e=>{if(e.target.value!==v&&!renumber(i,e.target.value)){e.target.value=v;e.target.setCustomValidity('That shot and take number is already used, or the number is invalid.');e.target.reportValidity()}}} onInput={e=>e.currentTarget.setCustomValidity('')}/>:i===5||i===6?<select data-rating={i===6?v:undefined} aria-label={cols[i]} disabled={readOnly} value={v} onChange={e=>i===6?t.set('rating',e.target.value):t.set('camera',e.target.value)}>{(i===6?ratings:['',...shotTypes.map(([s])=>s)]).map(s=><option key={s}>{s}</option>)}</select>:[4,7,8,9].includes(i)?<input aria-label={cols[i]} readOnly={readOnly} value={v} onChange={e=>t.set(({4:'name',7:'description',8:'note',9:'filename'} as Record<number,string>)[i],e.target.value)}/>:i===10?<TakeTags {...{doc,id,readOnly}}/>:v}</td>)}</tr>})}</tbody></table></div>{!all.length&&<p>Mark a passage in Shooting coverage to add a take.</p>}</article>
}
