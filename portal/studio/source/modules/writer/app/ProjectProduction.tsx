'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {visualInventory} from './visualAssets'
import {activeDepartments,departmentName} from './departments'
import {SummarySourceOptions,sourceFromValue,sourceValue} from './SummarySourceOptions'
import {projectSummarySource,setProjectSummarySource,chooseSummarySource,inheritsSummarySource,sceneSummaryBinding} from './sceneSynopsis'
import {screenplayLayout} from './sceneLayout'
import {productionCompletion} from './sheetData'

export const progressTab='@view/production'
export function ProjectProduction({doc,open,scene}:{doc:Y.Doc;scene?:string;readOnly?:boolean;open:(department:string)=>void}){
  const [sort,sortBy]=useState('department')
  const inv=visualInventory(doc),items=scene?(inv.byScene.get(scene)||[]):[...inv.items.values()],departments=activeDepartments(doc)
  const rows=departments.map(id=>({id,name:departmentName(doc,id),...productionCompletion(doc,items.filter(item=>item.category===id).map(item=>item.key))}))
  rows.sort((a,b)=>(sort==='remaining'?(b.total-b.done)-(a.total-a.done):sort==='progress'?a.percent-b.percent:0)||a.name.localeCompare(b.name))
  const total=rows.reduce((n,row)=>n+row.total,0),done=rows.reduce((n,row)=>n+row.done,0)
  return <section className="project-progress"><header><h3>{scene?'Scene '+(screenplayLayout(doc).scenes.find(s=>s.id===scene)?.number||''):'All scenes'}</h3><strong>{total?Math.round(100*done/total):0}%</strong><span>{done} of {total} items complete</span>
    </header>
    <details><summary>Department progress</summary><label>Sort <select value={sort} onChange={e=>sortBy(e.target.value)}><option value="department">Department</option><option value="remaining">Most remaining</option><option value="progress">Least complete</option></select></label>
    <table><thead><tr><th>Department</th><th>Done</th><th>Remaining</th><th>Progress</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><th><button type="button" onClick={()=>open(r.id)}>{r.name}</button></th><td>{r.done}</td><td>{r.total-r.done}</td><td>{r.total>0&&<><progress max={100} value={r.percent}/>{r.percent}%</>}</td></tr>)}</tbody></table></details></section>
}

export function SummaryColumnSource({doc,readOnly}:{doc:Y.Doc;readOnly:boolean}){
  const mixed=screenplayLayout(doc).scenes.some(scene=>!inheritsSummarySource(doc,scene.id)||!sceneSummaryBinding(doc,scene.id).follow)
  const source=sourceValue(projectSummarySource(doc))
  function apply(value:string){if(!readOnly)doc.transact(()=>{
    setProjectSummarySource(doc,sourceFromValue(value))
    for(const scene of screenplayLayout(doc).scenes)chooseSummarySource(doc,scene.id,{kind:'project'},true)
  })}
  return (<label className="summary-column-source"><select aria-label="Summary source for all scenes" value={mixed?"@mixed":source} disabled={readOnly} onChange={e=>apply(e.target.value)}>{mixed&&<option disabled value="@mixed">Individual scene sources</option>}<SummarySourceOptions doc={doc} selected={source}/></select></label>)
}
