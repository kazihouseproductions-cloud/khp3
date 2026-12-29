import type * as Y from 'yjs'
import {screenplayLayout} from './sceneLayout'
import {languagePassage} from './languageVersions'
import {addTake,recordMarks,coveredIntervals,marksOf,takesOf,tokens,type Mark} from './coverageData'

export function coverageLedger(doc:Y.Doc,language:string,scriptId='main'){
  const layout=screenplayLayout(doc),takes=[...takesOf(doc)].filter(([,t])=>(t.get('scriptId')||'main')===scriptId&&t.get('language')===language)
  const marks=new Map<string,{takeId:string;mark:Mark}[]>()
  for(const [takeId,take] of takes)for(const mark of marksOf(take).values()){
    const list=marks.get(mark.id)||[];list.push({takeId,mark});marks.set(mark.id,list)
  }
  const scenes=layout.scenes.map((scene,index)=>{
    let words=0,covered=0,dialogue=0,spoken=0
    const entries=scene.rows.flatMap(r=>'entry' in r?[r.entry]:r.columns.flat())
    for(const entry of entries){
      const text=languagePassage(doc,entry.id,language),ranges=coveredIntervals(text,(marks.get(entry.id)||[]).map(v=>v.mark))
      for(const token of tokens(text)){
        const hit=ranges.some(([a,b])=>token.at<b&&token.end>a)
        words++;if(hit)covered++
        if(entry.type==='Dialogue'){dialogue++;if(hit)spoken++}
      }
    }
    return {id:scene.id,number:scene.number||String(index+1),heading:scene.heading,words,covered,dialogue,spoken,takes:takes.filter(([,t])=>t.get('sceneId')===scene.id)}
  })
  return {scenes,marks}
}
export function takeCoveredWords(doc:Y.Doc,take:Y.Map<unknown>){
  const groups=new Map<string,Mark[]>()
  for(const mark of marksOf(take).values()){
    const list=groups.get(mark.id)||[];list.push(mark);groups.set(mark.id,list)
  }
  let count=0
  for(const [id,marks] of groups){
    const text=languagePassage(doc,id,String(take.get('language'))),ranges=coveredIntervals(text,marks)
    count+=tokens(text).filter(token=>ranges.some(([start,end])=>token.at<end&&token.end>start)).length
  }
  return count
}
export function takeName(t:Y.Map<unknown>){return String(t.get('name')||'').trim()||'Take '+String(t.get('number'))}
export function shotLabel(t:Y.Map<unknown>){return String(t.get('shot')||t.get('number'))}
export const coveragePercent=(covered:number,total:number)=>total?Math.round(100*covered/total):0

export function recordStroke(doc:Y.Doc,language:string,author:string,items:Mark[],x:number,retake:Y.Map<unknown>|undefined,origin:unknown,requestedShot?:{scene:string;number:number;take?:number;scriptId?:string}){
  const {sceneFor}=screenplayLayout(doc)
  const groups=new Map<string,Mark[]>()
  for(const item of items){
    const sceneId=sceneFor.get(item.id)
    if(!sceneId)continue
    const group=groups.get(sceneId)||[]
    group.push(item)
    groups.set(sceneId,group)
  }
  let last=''
  const strokeGroup=crypto.randomUUID()
  doc.transact(()=>{
    for(const [sceneId,passages] of groups){
      const scriptId=requestedShot?.scriptId||'main'
      const previous=[...takesOf(doc).values()].filter(t=>(t.get('scriptId')||'main')===scriptId&&t.get('sceneId')===sceneId&&t.get('language')===language)
      const shot=requestedShot?.scene===sceneId?requestedShot.number:retake?.get('sceneId')===sceneId?Number(shotLabel(retake)):requestedShot?Math.max(1,...previous.map(t=>Number(shotLabel(t))||1)):1+Math.max(0,...previous.map(t=>Number(shotLabel(t))||0))
      const blocks=new Set(passages.map(p=>p.id))
      const occupied=previous.filter(t=>[...marksOf(t).values()].some(m=>blocks.has(m.id))).map(t=>Number(t.get('strokeX')??.14))
      const lanes=[0,1,-1,2,-2,3,-3,4,-4].map(d=>x+d*.047).filter(v=>v>.03&&v<.97)
      last=addTake(doc,sceneId,language,author,shot,requestedShot?.scene===sceneId?requestedShot.take:undefined,scriptId)
      const take=takesOf(doc).get(last)!
      take.set('shot',shot)
      take.set('camera',doc.getMap<string>('shotSetups').get(JSON.stringify([sceneId,language,shot]))||'')
      take.set('strokeGroup',strokeGroup)
      take.set('strokeX',lanes.find(v=>occupied.every(o=>Math.abs(v-o)>.037))??x)
      recordMarks(doc,take,passages)
    }
  },origin)
  return last
}
