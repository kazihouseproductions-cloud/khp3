import * as Y from 'yjs'
import {editorOrigin,type ScriptBlock} from './model'

export type Writer={id:string;name:string}
export type Revision=Writer&{color:string}
type WriterSetting=Revision&{on:boolean}
export type Cut=Revision&{block:string;at:number;anchor:Uint8Array;body:string;time:number}
export type LocatedCut=Cut&{key:string;offset:number}
const palette=['#285ca4','#8047a3','#256c55','#a54836','#83631d','#286c83','#9a3f65']
const hex=(s:unknown)=>/^#[a-f0-9]{6}$/i.test(String(s||''))
export const writers=(d:Y.Doc)=>d.getMap<WriterSetting>('revisionWriters')
export function writerSetting(doc:Y.Doc,writer:Writer):WriterSetting{
  const list=writers(doc), saved=list.get(writer.id)
  if(saved)return {...saved,name:writer.name}
  const old=doc.getMap('meta').get('revisionColor'),used=new Set([...list.values()].map(w=>w.color))
  const color=!list.size&&hex(old)?String(old):palette.find(c=>!used.has(c))||palette[list.size%palette.length]
  return {...writer,color,on:hex(old)}
}
export function setWriter(doc:Y.Doc,writer:Writer,change:{on?:boolean;color?:string}){
  doc.transact(()=>writers(doc).set(writer.id,{...writerSetting(doc,writer),...change}),editorOrigin)
}
export function attributed(attrs:Record<string,unknown>|undefined,rev?:Revision){
  const result={...attrs}
  for(const key of ['revisionColor','revisionAuthor','revisionWriter','fdxRevisionId'])delete result[key]
  if(rev)Object.assign(result,{revisionColor:rev.color,revisionAuthor:rev.name,revisionWriter:rev.id})
  return result
}
const cuts=(doc:Y.Doc)=>doc.getMap<Cut>('revisionCuts')
function position(text:Y.Text,cut:Cut){
  const p=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(cut.anchor),text.doc!)
  return p?.type===text?p.index:Math.min(cut.at,text.length)
}
export function blockCuts(block:ScriptBlock):LocatedCut[]{
  const doc=block.doc
  if(!doc)return []
  const text=block.get('text') as Y.Text,result:LocatedCut[]=[]
  for(const [key,cut] of cuts(doc))if(cut.block===block.get('id')&&Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(cut.anchor),doc)?.type===text)result.push({...cut,key,offset:position(text,cut)})
  return result.sort((a,b)=>a.offset-b.offset||a.time-b.time||a.key.localeCompare(b.key))
}
function anchored(block:ScriptBlock,at:number){
  return {block:String(block.get('id')),at,anchor:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(block.get('text'),at,-1))}
}
export function moveCut(cut:LocatedCut,block:ScriptBlock,at:number){
  const {key,offset,...data}=cut
  cuts(block.doc!).set(key,{...data,...anchored(block,at)})
}
export function recordCut(block:ScriptBlock,start:number,end:number,rev:Revision,body?:string){
  const text=block.get('text') as Y.Text,doc=block.doc!
  let deleted=body??text.toString().slice(start,end)
  if(!deleted)return
  // Coalesce neighboring keystrokes in reading order, including repeated Backspace.
  const marks=blockCuts(block).filter(c=>c.id===rev.id&&c.color===rev.color&&(c.offset===start||c.offset===end))
  deleted=marks.filter(c=>c.offset===start).map(c=>c.body).join('')+deleted+marks.filter(c=>c.offset!==start).map(c=>c.body).join('')
  for(const mark of marks)cuts(doc).delete(mark.key)
  cuts(doc).set(crypto.randomUUID(),{...rev,...anchored(block,start),body:deleted,time:Date.now()})
}

