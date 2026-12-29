import type {FeedbackMarkerMode} from './timelinePresentation'

const options = ['author','recipient','department','status'] as const
type Field = typeof options[number]
const labels = ['Given by','Assigned to','Department','Status']

export function markerFields(mode:FeedbackMarkerMode):Field[]{
  if(mode!=='all')return [mode]
  try{
    const saved=JSON.parse(localStorage.getItem('qMarkerFields')||'null')
    if(Array.isArray(saved)){
      const selected=options.filter(k=>saved.includes(k))
      if(selected.length)return selected
    }
  }catch{}
  return [...options]
}

export function MarkerFields({mode,visible,change,children}:{children?:React.ReactNode;mode:FeedbackMarkerMode;visible:boolean;change:(mode:FeedbackMarkerMode,visible:boolean)=>void}){
  const fields=visible?markerFields(mode):[]
  function toggle(key:FeedbackMarkerMode){
    const next=key==='all'?(fields.length===4?[]:[...options]):
      fields.includes(key)?fields.filter(k=>k!==key):[...fields,key]
    if(next.length>1)localStorage.setItem('qMarkerFields',JSON.stringify(next))
    change(next.length>1?'all':next[0]||'author',next.length>0)
  }
  return <div className="sf-marker-fields" role="group" aria-label="Marker details">
    {options.map((key,i)=><label className="sf-review-checkbox" key={key}><input type="checkbox" checked={fields.includes(key)} onChange={()=>toggle(key)}/>{labels[i]}</label>)}
    <label className="sf-review-checkbox"><input type="checkbox" checked={fields.length===4} onChange={()=>toggle('all')}/>Stack all</label>
    {children}
  </div>
}
