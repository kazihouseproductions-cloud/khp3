import type * as Y from 'yjs'
import {screenplayLayout,type Entry,type SceneSpan} from './sceneLayout'
import {visualInventory} from './visualAssets'

export type PassageRange={start:number;end:number}
const empty:PassageRange[]=[]
export function assetPassageRanges(doc:Y.Doc,assetKey:string|undefined,blockId:string,text:string):PassageRange[]{
  if(!assetKey)return empty
  const hits=visualInventory(doc).byBlock.get(blockId)
  if(!hits)return empty
  const ranges=hits.filter(hit=>hit.key===assetKey&&hit.end>hit.start&&hit.start>=0&&hit.start<text.length)
    .map(hit=>({start:hit.start,end:Math.min(hit.end,text.length)})).sort((a,b)=>a.start-b.start||b.end-a.end)
  const merged:PassageRange[]=[]
  for(const range of ranges){
    const last=merged.at(-1)
    if(last&&range.start<=last.end)last.end=Math.max(last.end,range.end)
    else merged.push(range)
  }
  return merged
}
export function passagePieces(text:string,ranges:PassageRange[],start=0,end=text.length){
  const pieces:{text:string;marked:boolean}[]=[]
  let position=start
  for(const range of ranges){
    const left=Math.max(start,range.start),right=Math.min(end,range.end)
    if(right<=left)continue
    if(left>position)pieces.push({text:text.slice(position,left),marked:false})
    pieces.push({text:text.slice(left,right),marked:true})
    position=right
  }
  if(position<end)pieces.push({text:text.slice(position,end),marked:false})
  return pieces
}
const cache=new WeakMap<ReturnType<typeof screenplayLayout>,Map<string,SceneSpan>>()
export function appearanceScene(doc:Y.Doc,id:string){
  const layout=screenplayLayout(doc)
  let scenes=cache.get(layout)
  if(!scenes){scenes=new Map(layout.scenes.map(s=>[s.id,s]));cache.set(layout,scenes)}
  return scenes.get(id)
}
export function sceneEntries(scene:SceneSpan):Entry[]{return scene.rows.flatMap(row=>'entry' in row?[row.entry]:row.columns.flat())}
export function firstAppearanceBlock(doc:Y.Doc,assetKey:string|undefined,sceneId:string){
  if(!assetKey)return sceneId
  const uses=visualInventory(doc).items.get(assetKey)?.uses.filter(u=>u.sceneId===sceneId&&u.end!==undefined&&u.start!==undefined)
  if(!uses?.length)return sceneId
  const scene=appearanceScene(doc,sceneId)
  if(!scene)return sceneId
  const ids=new Set(uses.map(u=>u.blockId))
  return sceneEntries(scene).find(entry=>ids.has(entry.id))?.id||sceneId
}
export function excerptBounds(text:string,ranges:PassageRange[],limit=130){
  if(text.length<=limit)return {start:0,end:text.length}
  const hit=ranges[0]
  let start=hit?Math.max(0,hit.start-Math.floor(limit/3)):0
  const previous=text.lastIndexOf(' ',start)
  if(start&&previous>=start-12)start=previous+1
  let end=Math.min(text.length,Math.max(start+limit,hit?Math.min(hit.end,start+limit+50):0))
  const next=text.indexOf(' ',end)
  if(next>=end&&next<=end+12)end=next
  return {start,end}
}
