import * as Y from 'yjs'
import {readSpan,type FeedbackSpan} from './feedback'
import {editorOrigin,type ScriptBlock} from './model'
import {blockCuts,moveCut} from './revisions'

type Edit={start:number;end:number;value:string}
type Mark={blockId:string;quote:string;asset:string;from:ReturnType<typeof Y.relativePositionToJSON>;to:ReturnType<typeof Y.relativePositionToJSON>}
function mappedOffset(offset:number,edits:Edit[]){
  let delta=0
  for(const e of edits){
    if(offset<=e.start)break
    if(offset<e.end)return e.start+delta+Math.round((offset-e.start)*e.value.length/(e.end-e.start))
    delta+=e.value.length-(e.end-e.start)
  }
  return offset+delta
}

// Apply wording changes as one undoable edit and retain inline formatting, review ranges,
// and explicit prop assignments even when every character of the old name is replaced.
export function rewriteBlock(block:ScriptBlock,changes:Edit[]){
  const doc=block.doc,text=block.get('text'),id=block.get('id')
  if(!doc||!text)return
  const before=text.toString()
  const edits=changes.filter(c=>c.end>=c.start&&before.slice(c.start,c.end)!==c.value).sort((a,b)=>a.start-b.start)
  if(!edits.length)return
  if(edits.some((e,i)=>e.start<0||e.end>text.length||(i>0&&edits[i-1].end>e.start)))throw Error('Overlapping screenplay edits')
  const overlap=(a:number,b:number)=>edits.some(e=>e.start<=b&&a<=e.end)
  const currentNotes=doc.getArray<Y.Map<unknown>>('notes'),currentMarks=doc.getMap<Mark>('propMentions')
  const retainedCuts=blockCuts(block).filter(c=>overlap(c.offset,c.offset))
  const retainedMarks=[...currentMarks].flatMap(([key,m])=>{
    if(m.blockId!==id)return []
    const a=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(m.from),doc)
    const b=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(m.to),doc)
    return a?.type===text&&b?.type===text&&a.index<b.index&&overlap(a.index,b.index)?[{key,m,start:a.index,end:b.index}]:[]
  })
  const retainedNotes=[...currentNotes].flatMap(note=>{
    const parts=note.get('parts') as FeedbackSpan[]|undefined
    const list=parts||[{blockId:String(note.get('blockId')),rangeStart:note.get('rangeStart') as Uint8Array,rangeEnd:note.get('rangeEnd') as Uint8Array}]
    const ranges=list.map(p=>p.blockId===id?readSpan(doc,text,p.rangeStart,p.rangeEnd):null)
    return ranges.some(r=>r&&overlap(r.start,r.end))?[{note,list,ranges,multi:!!parts}]:[]
  })
  // Map formatting boundaries separately for each replacement. Preserve unchanged
  // CRDT characters outside its source range for cursors in other paragraphs.
  let pos=0
  const runs=text.toDelta().map((r:{insert:string;attributes?:Record<string,unknown>})=>{
    const start=pos;pos+=r.insert.length;return {start,end:pos,attrs:r.attributes||{}}
  })
  doc.transact(()=>{
    for(const e of [...edits].reverse()){
      const len=e.end-e.start
      const pieces=runs.filter((r:{start:number;end:number})=>r.end>e.start&&r.start<e.end)
      if(len)text.delete(e.start,len)
      if(!e.value)continue
      if(!pieces.length){const prior=runs.find((r:{start:number;end:number})=>r.start<=e.start&&e.start<r.end)||runs.at(-1);text.insert(e.start,e.value,prior?.attrs||{});continue}
      let taken=0
      for(const r of pieces){
        let end=Math.round((Math.min(r.end,e.end)-e.start)*e.value.length/len)
        if(end<e.value.length&&/[\uDC00-\uDFFF]/.test(e.value[end]))end++
        if(end>taken)text.insert(e.start+taken,e.value.slice(taken,end),r.attrs)
        taken=end
      }
    }
    const rel=(n:number,assoc:number)=>Y.createRelativePositionFromTypeIndex(text,mappedOffset(n,edits),assoc)
    for(const {key,m,start,end} of retainedMarks){
      const from=Y.relativePositionToJSON(rel(start,0)),to=Y.relativePositionToJSON(rel(end,-1))
      const nextKey=JSON.stringify([id,from.item,to.item])
      if(key!==nextKey)currentMarks.delete(key)
      currentMarks.set(nextKey,{...m,from,to,quote:text.toString().slice(mappedOffset(start,edits),mappedOffset(end,edits))})
    }
    for(const {note,list,ranges,multi} of retainedNotes){
      const next=list.map((p,i)=>ranges[i]?{...p,rangeStart:Y.encodeRelativePosition(rel(ranges[i]!.start,0)),rangeEnd:Y.encodeRelativePosition(rel(ranges[i]!.end,-1))}:p)
      if(ranges[0]){note.set('rangeStart',next[0].rangeStart);note.set('rangeEnd',next[0].rangeEnd)}
      if(multi)note.set('parts',next)
    }
    for(const cut of retainedCuts)moveCut(cut,block,mappedOffset(cut.offset,edits))
  },editorOrigin)
}
