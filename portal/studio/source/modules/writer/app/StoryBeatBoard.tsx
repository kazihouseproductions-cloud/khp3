'use client'
import * as Y from 'yjs'
import {useReducer,useEffect,useState} from 'react'
import {screenplayLayout} from './sceneLayout'
import {beatText} from './beatSheet'
import {summaryDocuments,summarySections,matchSummarySection} from './summaryDocuments'
import {sourceSummary} from './sceneSynopsis'
import {sceneDisplayName,beatNotes} from './sceneNames'
import {visualInventory} from './visualAssets'
import {sceneColor} from './writing'
import {editorOrigin} from './model'
import {useStoryView} from './storyView'
import {writeField} from './treatments'

const structures:Record<string,string[]>={
 'Three acts':['Setup','Confrontation','Resolution'],
 'Five acts':['Exposition','Rising action','Climax','Falling action','Resolution'],
 'Hero’s journey':['Ordinary world','Call to adventure','Refusal','Mentor','Threshold','Tests and allies','Approach','Ordeal','Reward','Road back','Resurrection','Return'],
 'Dan Harmon':['You','Need','Go','Search','Find','Take','Return','Change']
}
const transfer='application/x-cutroom-story'
export function StoryBeatBoard({doc,readOnly,openScript,tray=false}:{doc:Y.Doc;readOnly:boolean;openScript?:(id:string)=>void;tray?:boolean}){
 const [,refresh]=useReducer(n=>n+1,0)
 useEffect(()=>{doc.on('update',refresh);return()=>{doc.off('update',refresh)}},[doc])
 const prefs=doc.getMap<string>('storyStructure'),template=prefs.get('template')||'Three acts'
 const custom=doc.getMap<string[]>('customStoryStructures'),labels=doc.getMap<string>('storySectionLabels')
 const sections=custom.get(template)||structures[template]||structures['Three acts'],places=doc.getMap<number>('storyBeatPlacement'),ranks=doc.getMap<number>('storyBeatRanks')
 const colors=doc.getMap<string>('storyFrameColors'),sizes=doc.getMap<{w:number;h:number}>('storySectionSizes')
 const [{mode,src,zoom,grid},updateView]=useStoryView(doc),[creating,create]=useState(false)
 const [name,setName]=useState(''),[sectionText,setSections]=useState(''),[active,activate]=useState(0)
 const scenes=screenplayLayout(doc).scenes,beats=doc.getArray<Y.Map<unknown>>('beats'),docs=summaryDocuments(doc)
 const ids=[...scenes.map(s=>'s:'+s.id),...beats.toArray().map(b=>'b:'+b.get('id'))],key=(id:string)=>JSON.stringify([template,id])
 const group=(i:number)=>ids.filter(id=>places.get(key(id))===i).sort((a,b)=>(ranks.get(key(a))??ids.indexOf(a))-(ranks.get(key(b))??ids.indexOf(b)))
 function place(id:string,i:number,before?:string){if(readOnly||!ids.includes(id)||before===id)return
   doc.transact(()=>{if(i<0){places.delete(key(id));return}const order=group(i).filter(x=>x!==id);const at=before?order.indexOf(before):-1;order.splice(at<0?order.length:at,0,id);places.set(key(id),i);order.forEach((x,n)=>ranks.set(key(x),n))},editorOrigin)
 }
 function addBeat(i:number){if(readOnly)return;const b=new Y.Map(),id=crypto.randomUUID();b.set('id',id);b.set('title',new Y.Text('New beat'));b.set('description',new Y.Text());doc.transact(()=>{beats.push([b]);if(i>=0)places.set(key('b:'+id),i)},editorOrigin)}
 function drop(e:React.DragEvent,i:number,before?:string){if(!e.dataTransfer.types.includes(transfer))return;e.preventDefault();e.stopPropagation();place(e.dataTransfer.getData(transfer),i,before)}
 function card(id:string,frame?:number){
   const sid=id.slice(2),s=scenes.find(s=>s.id===sid),b=s?undefined:beats.toArray().find(b=>b.get('id')===sid)
   const target=s?.id||String(b?.get('sceneId')||''),title=s?(sceneDisplayName(doc,sid)||s.heading):String(b?.get('title')||'Beat')
   const d=docs.find(d=>d.id===src)||(src==='auto'?docs.find(d=>d.treatment):undefined)
   const beat=s?beatText(doc,sid).toString():'',ordinal=s?scenes.indexOf(s):0,sections=d?summarySections(d):[],treatment=s&&d?(matchSummarySection(sections,s,ordinal+1,false)||(d.treatment?sections[ordinal]:undefined))?.text:''
   const text=s?(src==='auto'?beat||treatment||sourceSummary(doc,s,{kind:'script'}).text:src==='notes'?beatNotes(doc,sid):src==='beat'?beat:d?treatment:sourceSummary(doc,s,{kind:'script'}).text):String(b?.get('description')||'')
   const notes=doc.getMap('sceneCardInfo')
   return <article key={id} draggable={!readOnly} onDragStart={e=>{e.dataTransfer.setData(transfer,id);e.dataTransfer.effectAllowed='move'}} onDragOver={e=>e.preventDefault()} onDrop={frame===undefined?undefined:e=>drop(e,frame,id)} onDoubleClick={e=>{if(!(e.target as Element).closest('input,select,textarea,button')&&target)openScript?.(target)}} style={{background:s?sceneColor(doc,sid)||undefined:undefined}}>
   <header>{s&&<b>{s.number||ordinal+1}.</b>}{b&&!readOnly?<input aria-label="Beat title" value={title} onChange={e=>writeField(b,'title',e.target.value)}/>:<strong>{title}</strong>}{target&&<button title="Open screenplay" onClick={()=>openScript?.(target)}>↗</button>}</header>
   {mode==='Notes'?<textarea aria-label="Beat notes" placeholder="Notes" readOnly={readOnly} value={String(notes.get(sid)||'')} onChange={e=>writeField(notes,sid,e.target.value)}/>:mode==='Info'&&s?<small>{(visualInventory(doc).byScene.get(sid)||[]).map(a=>a.name).join(' · ')}</small>:b&&!readOnly?<textarea aria-label="Beat description" placeholder="Describe this beat" value={text} onChange={e=>writeField(b,'description',e.target.value)}/>:<p>{text}</p>}
   {b&&!readOnly&&<select aria-label="Linked scene" value={target} onChange={e=>b.set('sceneId',e.target.value)}><option value="">Link scene…</option>{scenes.map((sc,n)=><option key={sc.id} value={sc.id}>{sc.number||n+1}. {sc.heading}</option>)}</select>}
   {tray&&!readOnly&&<select aria-label={'Frame for '+title} value={places.get(key(id))??-1} onChange={e=>place(id,Number(e.target.value))}><option value={-1}>Unplaced</option>{sectionsForPicker()}</select>}
   </article>
 }
 function sectionsForPicker(){return sections.map((s,i)=><option key={i} value={i}>{labels.get(key(String(i)))||s}</option>)}
 const view=<select aria-label="Card content" value={mode} onChange={e=>updateView({mode:e.target.value})}>{['Summary','Info','Notes'].map(t=><option key={t}>{t}</option>)}</select>
 const controls=<>{view}{mode==='Summary'&&<select aria-label="Summary source" value={src} onChange={e=>updateView({src:e.target.value})}><option value="auto">Automatic</option><option value="script">Screenplay</option><option value="beat">Beat sheet</option><option value="notes">Beat notes</option>{docs.map(d=><option key={d.id} value={d.id}>{d.treatment?'Treatment · ':''}{d.title}</option>)}</select>}
 <select aria-label="Cards inside frames" value={grid?'grid':'list'} onChange={e=>updateView({grid:e.target.value==='grid'})}><option value="list">List</option><option value="grid">Grid</option></select><select aria-label="Board zoom" value={zoom} onChange={e=>updateView({zoom:+e.target.value})}>{[50,75,90,100,125,150,200].map(n=><option key={n} value={n}>{n}%</option>)}</select></>
 if(tray)return <div className="story-tray" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,-1)}><header><h3>Scene cards & beats</h3><details><summary>View</summary>{controls}</details>{!readOnly&&<button onClick={()=>addBeat(-1)}>+ Beat</button>}</header>{ids.map(id=>card(id))}</div>
 return <div className="story-board"><header><select aria-label="Story structure" disabled={readOnly} value={template} onChange={e=>{prefs.set('template',e.target.value);activate(0)}}>{[...Object.keys(structures),...custom.keys()].map(t=><option key={t}>{t}</option>)}</select>{!readOnly&&<button onClick={()=>{create(!creating);setName('');setSections(sections.map((s,i)=>labels.get(key(String(i)))||s).join('\n'))}}>+ Structure</button>}{controls}<button disabled={readOnly} onClick={()=>addBeat(Math.min(active,sections.length-1))}>+ Beat</button><button onClick={()=>window.dispatchEvent(new CustomEvent('cutroom-beat-tray',{detail:{doc}}))}>Scene cards & beats</button></header>
 {creating&&<form className="story-create" onSubmit={e=>{e.preventDefault();const n=name.trim(),rows=sectionText.split('\n').map(s=>s.trim()).filter(Boolean);if(!n||!rows.length||Object.hasOwn(structures,n)||custom.has(n))return;doc.transact(()=>{custom.set(n,rows);prefs.set('template',n)});activate(0);create(false)}}><input autoFocus required placeholder="Structure name" aria-label="Structure name" value={name} onChange={e=>setName(e.target.value)}/><textarea required aria-label="One frame name per line" value={sectionText} onChange={e=>setSections(e.target.value)}/><button disabled={!name.trim()||Object.hasOwn(structures,name.trim())||custom.has(name.trim())}>Create structure</button><button type="button" onClick={()=>create(false)}>Cancel</button></form>}
 <div className="story-workspace"><main><div className="story-frames" style={{zoom:zoom/100}}>{sections.map((name,i)=>{const k=key(String(i)),dims=sizes.get(k);return <section key={k} data-active={active===i} style={{width:dims?.w,height:dims?.h,resize:readOnly?'none':'both',background:colors.get(k)}} onPointerUp={e=>{const r=e.currentTarget;if(!readOnly&&(Math.abs(r.offsetWidth-(dims?.w??300))>2||Math.abs(r.offsetHeight-(dims?.h??330))>2))sizes.set(k,{w:r.offsetWidth,h:r.offsetHeight})}} onClick={()=>activate(i)} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,i)}><header><b>{i+1}.</b><input aria-label={'Frame '+(i+1)+' name'} readOnly={readOnly} value={labels.get(k)??name} onChange={e=>labels.set(k,e.target.value)}/><input type="color" aria-label={'Frame '+(i+1)+' color'} disabled={readOnly} value={colors.get(k)||'#e6ebe2'} onChange={e=>colors.set(k,e.target.value)}/></header><div className="story-contents" data-grid={grid}>{group(i).map(id=>card(id,i))}</div></section>})}</div></main></div></div>
}
