import type * as Y from 'yjs'
import {departmentRemoved} from './catalog'
import {departmentColor} from './departmentColors'
import {departmentName} from './departments'
import {visualInventory} from './visualAssets'

export type TagVisibility=boolean|readonly string[]
export const tagVisible=(show:TagVisibility,category:string)=>show===true||Array.isArray(show)&&show.includes(category)
export type ScriptMark={start:number;end:number;lookup:boolean;key?:string;kind?:string;color?:string;colors?:string[];label?:string;keys?:string[]}
type BlockMarks={runs:ScriptMark[];signature:string}
const empty:BlockMarks={runs:[],signature:''}
const byInventory=new WeakMap<ReturnType<typeof visualInventory>,Map<string,BlockMarks>>()
export function scriptMarks(doc:Y.Doc,blockId:string,type:string,showTags:TagVisibility,lookup?:string):BlockMarks{
  if(!showTags&&!lookup)return empty
  const inventory=visualInventory(doc),matches=inventory.byBlock.get(blockId)
  if(!matches?.length)return empty
  let cache=byInventory.get(inventory)
  if(!cache){cache=new Map();byInventory.set(inventory,cache)}
  const identity=JSON.stringify([blockId,type,showTags,lookup])
  const saved=cache.get(identity)
  if(saved)return saved
  const preferred=type==='Character'?'Cast':type==='Scene Heading'?'Locations':''
  const hits=matches.map(hit=>({...hit,asset:inventory.items.get(hit.key)!}))
    .filter(hit=>hit.key===lookup||(tagVisible(showTags,hit.asset.category)&&!departmentRemoved(doc,hit.asset.category)))
    .sort((a,b)=>Number(b.asset.category===preferred)-Number(a.asset.category===preferred)||(a.end-a.start)-(b.end-b.start))
  if(!hits.length){cache.set(identity,empty);return empty}
  const boundaries=[...new Set(hits.flatMap(hit=>[hit.start,hit.end]))].sort((a,b)=>a-b)
  const marks:ScriptMark[]=[]
  for(let i=1;i<boundaries.length;i++){
    const start=boundaries[i-1],end=boundaries[i]
    const active=hits.filter(hit=>hit.start<=start&&hit.end>=end)
    if(!active.length)continue
    const visible=active.filter(hit=>(tagVisible(showTags,hit.asset.category)&&!departmentRemoved(doc,hit.asset.category)))
    const asset=visible[0]?.asset,category=asset?.category
    const keys=[...new Set(visible.map(hit=>hit.key))]
    const mark:ScriptMark={start,end,lookup:!!lookup&&active.some(hit=>hit.key===lookup)}
    if(asset&&category){
      mark.key=asset.key
      mark.keys=keys
      mark.kind=category==='Cast'?'cast':category==='Props'?'prop':category==='Locations'?'location':['Art','Sets','Set dressing'].includes(category)?'art':'other'
      mark.colors=[...new Set(visible.map(hit=>departmentColor(doc,hit.asset.category)))]
      mark.color=mark.colors[0]
      mark.label=type==='Scene Heading'?'Open scene info':keys.map(key=>{const item=inventory.items.get(key)!;return departmentName(doc,item.category)+' · '+item.name}).join(' / ')
    }
    const prev=marks.at(-1)
    if(prev&&prev.end===start&&prev.lookup===mark.lookup&&JSON.stringify(prev.keys)===JSON.stringify(mark.keys))prev.end=end
    else marks.push(mark)
  }
  const result={runs:marks,signature:JSON.stringify(marks)}
  cache.set(identity,result);return result
}
export function renderMarkedRun(insert:string,start:number,marks:ScriptMark[]){
  const fragment=document.createDocumentFragment(),end=start+insert.length
  let from=start
  for(const mark of marks){
    if(mark.end<=from)continue
    if(mark.start>=end)break
    const left=Math.max(from,mark.start),right=Math.min(end,mark.end)
    if(left>from)fragment.append(document.createTextNode(insert.slice(from-start,left-start)))
    const el=document.createElement(mark.lookup?'mark':'span')
    if(mark.lookup)el.dataset.appearance='true'
    if(mark.key){el.dataset.scriptTag=mark.kind;if(left===mark.start)el.dataset.tagStart='true';if(right===mark.end)el.dataset.tagEnd='true';el.dataset.assetKey=mark.key;el.title=mark.label||'';if(mark.color)el.style.setProperty('--script-tag-color',mark.color)}
    if(mark.keys&&mark.keys.length>1)el.dataset.assetKeys=JSON.stringify(mark.keys)
    if(mark.colors&&mark.colors.length>1){
      const colors=mark.colors,n=colors.length
      for(const [property,weight] of [['--tag-stripes',64],['--tag-fill-stripes',16]] as const){
        const stops=colors.map((c,i)=>'color-mix(in srgb, '+c+' '+weight+'%, transparent) '+(100*i/n)+'% '+(100*(i+1)/n)+'%')
        el.style.setProperty(property,'linear-gradient(to right,'+stops.join(',')+')')
      }
    }
    el.textContent=insert.slice(left-start,right-start)
    fragment.append(el);from=right
  }
  if(from<end)fragment.append(document.createTextNode(insert.slice(from-start)))
  return fragment
}
