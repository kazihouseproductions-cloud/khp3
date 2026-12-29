import React from 'react'
import {sceneColor} from './flow/src/editor/timeline/sceneColors'
export function LabelMenu({mode,set,inline=false}){
 const modes=Object.entries({Words:'Scene and shot',Code:'Shot code',Scene:'Highlight scene',Shot:'Highlight shot',Only:'Shot'})
 if(inline)return <div style={{display:'grid',width:146,gap:2}}>{modes.map(([id,name])=><button key={id} aria-pressed={mode===id} onClick={e=>{localStorage.label46=id;set(id);e.currentTarget.closest('details').open=false}}>{name}</button>)}</div>
 return <select style={{maxWidth:155}} aria-label="Shot labeling" title="Shot labeling" value={mode} onChange={e=>{localStorage.label46=e.target.value;set(e.target.value)}}>{modes.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
}
export function Code46({s,mode,p=null}){
 const tag=n=>mode===n?{background:sceneColor(String(n==='Scene'?s.scene:s.shotCode)),color:'white',borderRadius:4,padding:'1px 4px'}:{}
 return <span style={{whiteSpace:'nowrap',fontWeight:650}}>{mode!=='Only'&&<>{mode==='Words'?'Scene ':''}<b style={tag('Scene')}>{s.scene}</b>{mode==='Words'?' · Shot ':'-'}</>}{mode==='Only'?'Shot ':''}<b style={tag('Shot')}>{s.shotCode}</b>{p!=null&&<small style={{fontWeight:500,opacity:.75}}> - {p}</small>}</span>
}
