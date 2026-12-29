import {columnName,formula} from './cell39.js'
import type * as Y from 'yjs'
import {useState} from 'react'
export function StructuredDocument({row,readOnly}:{row:Y.Map<unknown>;readOnly:boolean}){
 const sheet=row.get('kind')==='sheet',[current,select]=useState(0)
 const rows=Number(row.get('rows'))||(sheet?5:1),cols=Number(row.get('cols'))||3
 const indices=(n:number)=>Array.from({length:n},(_,i)=>i)
 function cell(key:string,label:string){return <input aria-label={label} readOnly={readOnly} value={String(row.get(key)||'')} onChange={e=>row.set(key,e.target.value)}/>}
 const [active,focus]=useState(''),[hidden,hide]=useState<number[]>([]),[wrap,fold]=useState(false),[sort,by]=useState(-1),[desc,reverse]=useState(false)
 const index=Math.min(current,rows-1)
 const read=(r,c)=>String(row.get('cell/'+r+'/'+c)??'')
 const all=[...new Set([...(row.get('order39') as number[]||[]),...indices(cols)])].filter(n=>n<cols)
 const visible=all.filter(n=>!hidden.includes(n))
 const order=indices(rows)
 if(sort>=0)order.sort((a,b)=>(desc?-1:1)*formula(read(a,sort),read,rows,cols).localeCompare(formula(read(b,sort),read,rows,cols),undefined,{numeric:true}))
 return <section className="structured-doc">{sheet?<><nav><button aria-pressed={wrap} onClick={()=>fold(!wrap)}>Wrap</button>
 <details><summary>Columns</summary>{all.map(c=><label key={c}><input type="checkbox" checked={visible.includes(c)} onChange={()=>hide(hidden.includes(c)?hidden.filter(i=>i!==c):[...hidden,c])}/>{columnName(c)} {String(row.get('heading'+c)||'')}</label>)}</details>
 {sort>=0&&<button onClick={()=>by(-1)}>Original order</button>}<small>ƒx　=A1+B1　=SUM(A1:A5)</small></nav>
 <table><thead><tr><th>#</th>{visible.map(c=><th key={c} draggable={!readOnly} onDragStart={e=>e.dataTransfer.setData('column39',String(c))} onDragOver={e=>e.preventDefault()} onDrop={e=>{
 e.preventDefault();const value=e.dataTransfer.getData('column39')
 if(!value||readOnly||!all.includes(+value))return
 const next=all.filter(n=>n!==+value);next.splice(all.indexOf(c),0,+value);row.set('order39',next)
 }}><div style={{resize:'horizontal',overflow:'hidden',width:165,minWidth:86}}><button onClick={()=>{reverse(sort===c&&!desc);by(c)}}>{columnName(c)} {sort===c?desc?'↓':'↑':'↕'}</button>{cell('heading'+c,'Column '+(c+1))}</div></th>)}</tr></thead>
 <tbody>{order.map(r=><tr key={r}><th>{r+1}</th>{visible.map(c=>{
 const k='cell/'+r+'/'+c,v=read(r,c)
 return <td key={c}><textarea rows={1} aria-label={columnName(c)+(r+1)} wrap={wrap?'soft':'off'} style={{fieldSizing:'content',whiteSpace:wrap?'pre-wrap':'pre'}} readOnly={readOnly} value={active===k?v:formula(v,read,rows,cols)} onFocus={()=>focus(k)} onBlur={()=>focus('')} onChange={e=>row.set(k,e.target.value)}/></td>
 })}</tr>)}</tbody></table>{!readOnly&&<><button onClick={()=>row.set('rows',rows+1)}>+ Row</button><button onClick={()=>row.set('cols',cols+1)}>+ Column</button></>}</>:<><nav>{indices(rows).map(r=><button key={r} aria-pressed={r===index} onClick={()=>select(r)}>{r+1}</button>)}{!readOnly&&<button onClick={()=>{row.set('rows',rows+1);select(rows)}}>+ Slide</button>}</nav><article>{cell('slideTitle'+index,'Slide title')}<textarea aria-label="Slide text" readOnly={readOnly} value={String(row.get('slideBody'+index)||'')} onChange={e=>row.set('slideBody'+index,e.target.value)}/></article></>}</section>
}
