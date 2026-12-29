import * as Y from 'yjs'
import { editorOrigin } from './model'

export const ratings = ['Unrated', 'Best', 'Good', 'Okay', 'Bad', 'No good'] as const
export type Passage = {id:string; type:string; text:string; speaker?:string}
export type Mark = {id:string; start:number; quote:string; whole?:boolean}
export type Take = Y.Map<unknown>
export const takesOf = (doc:Y.Doc) => doc.getMap<Take>('shootingTakes')
export const marksOf = (take:Take) => take.get('marks') as Y.Map<Mark>
export function addTake(doc:Y.Doc,sceneId:string,language:string,author:string,shot=1,requestedNumber?:number,scriptId='main') {
  const store=takesOf(doc), id=crypto.randomUUID()
  const numbers=[...store.values()].filter(t=>(t.get('scriptId')||'main')===scriptId&&t.get('sceneId')===sceneId&&t.get('language')===language&&Number(t.get('shot')||t.get('number'))===shot).map(t=>Number(t.get('number'))||0)
  const take=new Y.Map<unknown>()
  doc.transact(()=>{
    store.set(id,take)
    for(const [key,value] of Object.entries({scriptId,sceneId,language,author,shot,number:requestedNumber&&Number.isSafeInteger(requestedNumber)&&requestedNumber>0&&!numbers.includes(requestedNumber)?requestedNumber:1+Math.max(0,...numbers),created:new Date().toISOString(),rating:'Unrated',note:'',filename:''}))take.set(key,value)
    take.set('marks',new Y.Map<Mark>())
  },editorOrigin)
  return id
}
export function location(mark:Mark,text:string) {
  if(!mark.quote)return null
  if(text.slice(mark.start,mark.start+mark.quote.length)===mark.quote)return mark.start
  const pos=text.indexOf(mark.quote)
  return pos>=0&&text.indexOf(mark.quote,pos+1)<0?pos:null
}
export function tokens(text:string) {
  return [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map(m=>({word:m[0].normalize('NFC').toLowerCase(),at:m.index!,end:m.index!+m[0].length}))
}
// Match each transcript word at most once. Tied candidates stay visible for manual review.
export function suggestCoverage(rows:Passage[],transcript:string){
  const spoken=tokens(transcript), candidates=rows.filter(r=>r.type==='Dialogue').map(row=>({row,words:tokens(row.text)}))
  const result:{mark:Mark;speaker:string;ambiguous:boolean}[]=[]
  let floor=0,offset=0
  for(let t=0;t<spoken.length;){
    let length=0;const choices:{rowNo:number;start:number}[]=[]
    for(let i=floor;i<candidates.length;i++){
      const words=candidates[i].words
      for(let j=i===floor?offset:0;j<words.length;j++){
        if(words[j].word!==spoken[t].word)continue
        let n=1
        while(j+n<words.length&&t+n<spoken.length&&words[j+n].word===spoken[t+n].word)n++
        if(n<2&&words.length!==1)continue
        if(n>length){length=n;choices.length=0}
        if(n===length)choices.push({rowNo:i,start:j})
      }
    }
    for(const c of choices){
      const {row,words}=candidates[c.rowNo],start=words[c.start].at
      result.push({mark:{id:row.id,start,quote:row.text.slice(start,words[c.start+length-1].end)},speaker:row.speaker||'Dialogue',ambiguous:choices.length>1})
    }
    if(choices.length===1){floor=choices[0].rowNo;offset=choices[0].start+length}
    t+=length||1
  }
  return result
}
export function recordMarks(doc:Y.Doc,take:Take,marks:Mark[],erase=false){
  const target=marksOf(take)
  doc.transact(()=>{
    for(const mark of marks){
      if(erase||mark.whole)for(const [key,m] of target)if(m.id===mark.id)target.delete(key)
      if(!erase&&mark.quote)target.set(JSON.stringify([mark.id,mark.start,mark.quote]),mark)
    }
  },editorOrigin)
}
export function coveredIntervals(text:string,marks:Mark[]){
  const ranges=marks.flatMap(m=>{const start=location(m,text);return start===null?[]:[[start,start+m.quote.length]]}).sort((a,b)=>a[0]-b[0])
  const merged:number[][]=[]
  for(const r of ranges){const previous=merged.at(-1);if(previous&&previous[1]>=r[0])previous[1]=Math.max(previous[1],r[1]);else merged.push(r)}
  return merged
}
