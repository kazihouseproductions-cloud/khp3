import type {Clip} from "../project/types"
import type {RenderSpan} from "../media/mediaPlan"

export type TimelineRange = {start:number; end:number}

export function rangeBoundary(at:number, clips:Clip[], scale:number, snap:boolean, duration:number){
  let closest = at, distance = 9
  if(snap) for(const c of clips) for(const edge of [c.start,c.start+c.length]){
    const d = Math.abs(edge-at)*scale
    if(d<distance){closest=edge;distance=d}
  }
  return Math.max(0,Math.min(duration,closest))
}

// Keep source offsets, speed, fades and underlays aligned while the encoder starts at zero.
export function rangeSpans(spans:RenderSpan[],range:TimelineRange):RenderSpan[]{
  const shift=(c:Clip)=>({...c,start:c.start-range.start})
  return spans.flatMap(span=>{
    const start=Math.max(range.start,span.start)
    const end=Math.min(range.end,span.end)
    if(start>=end)return []
    return [{...span,start:start-range.start,end:end-range.start,
      offset:span.clip?span.offset+(start-span.start)*(span.clip.speed??1):0,
      clip:span.clip&&shift(span.clip),
      underlays:span.underlays?.map(shift)}]
  })
}
