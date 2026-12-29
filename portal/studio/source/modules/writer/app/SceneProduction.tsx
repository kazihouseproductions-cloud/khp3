import type * as Y from 'yjs'
import {departmentName} from './departments'
import {departmentColor} from './departmentColors'
import {cellValue,productionCompletion,productionStage,isCompleteStage} from './sheetData'
import type {VisualAsset} from './visualAssets'

export function SceneProduction({doc,members,categories}:{doc:Y.Doc;members:VisualAsset[];categories:string[]}){
  const items=members.filter(a=>categories.includes(a.category))
  const overall=productionCompletion(doc,items.map(a=>a.key))
  const pending=items.filter(a=>!isCompleteStage(doc,productionStage(doc,a.key)))
  const dates=pending.map(a=>cellValue(doc,a.key,'Due date')).filter(v=>/^\d{4}-\d\d-\d\d$/.test(v)).sort()
  const final=dates.at(-1),now=new Date(),today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())
  const days=final?Math.round((Date.parse(final+'T00:00:00Z')-today)/86400000):0
  if(!overall.total)return <small>No production items in this scene.</small>
  return <div className="scene-production"><strong>{overall.percent}% overall</strong><small>{overall.done} of {overall.total} items complete</small>
    {categories.map(c=>{const count=productionCompletion(doc,items.filter(a=>a.category===c).map(a=>a.key))
      if(!count.total)return null
      return <div className="dept-progress" key={c}><span>{departmentName(doc,c)}</span><span>{count.percent}%</span><progress aria-label={departmentName(doc,c)+' completion'} max={100} value={count.percent} style={{accentColor:departmentColor(doc,c)}}/></div>
    })}
    {final&&<small>Latest scheduled finish · {final} ({days===0?'today':Math.abs(days)+' days '+(days<0?'overdue':'away')})</small>}
    {pending.length>dates.length&&<small>{pending.length-dates.length} unfinished items without due dates</small>}
  </div>
}
