import * as Y from 'yjs'
import {blocksOf,editorOrigin,type ScriptBlock} from './model'
import {rewriteBlock} from './blockText'
import {recordCut,type Revision} from './revisions'

type Change={start:number;end:number;addition:string}
function changeBetween(before:string,after:string):Change {
  // Compare code points so revisions and rich styles never split a surrogate pair.
  const left=Array.from(before),right=Array.from(after),limit=Math.min(left.length,right.length)
  let start=0,end=0
  while(start<limit&&left[start]===right[start])start++
  while(end<limit-start&&left[left.length-end-1]===right[right.length-end-1])end++
  return {start:left.slice(0,start).join('').length,end:left.slice(0,left.length-end).join('').length,addition:right.slice(start,right.length-end).join('')}
}
export function resolvePassageChange(text:Y.Text,before:string,after:string,positions?:Y.RelativePosition[]){
  const doc=text.doc
  if(!doc)return null
  const current=text.toString()
  const change=changeBetween(before,after)
  let {start,end}=change
  if(current!==before) {
    if(positions) {
      const a=Y.createAbsolutePositionFromRelativePosition(positions[start],doc),b=Y.createAbsolutePositionFromRelativePosition(positions[end],doc)
      if(a?.type!==text||b?.type!==text)return null
      start=a.index;end=b.index
    }else{
      // A peer may have typed between the native input and React's render.
      const remote=changeBetween(before,current)
      if(remote.end<=start){const shift=remote.addition.length-(remote.end-remote.start);start+=shift;end+=shift}
      else if(remote.start<end)return null
    }
    if(current.slice(start,end)!==before.slice(change.start,change.end))return null
  }
  return {start,end,addition:change.addition}
}
export function editCardParagraph(block:ScriptBlock,before:string,after:string,revision?:Revision,positions?:Y.RelativePosition[]) {
  const doc=block.doc,text=block.get('text')
  if(!doc||!blocksOf(doc).toArray().includes(block)||before===after)return before===after
  if(text.toString()===after)return true
  const change=resolvePassageChange(text,before,after,positions)
  if(!change)return false
  const {start,end}=change
  // At a style boundary, a newly typed character inherits the character before the caret.
  const insertionStyle:Record<string,unknown>={}
  if(start===end&&change.addition&&text.length){
    let offset=0,left:Record<string,unknown>={},right:Record<string,unknown>={}
    for(const run of text.toDelta() as {insert:string;attributes?:Record<string,unknown>}[]){
      const next=offset+run.insert.length
      if(Math.max(0,start-1)>=offset&&Math.max(0,start-1)<next)left=run.attributes||{}
      if(start>=offset&&start<next){right=run.attributes||{};break}
      offset=next
    }
    for(const name of Object.keys(right))if(!(name in left))insertionStyle[name]=null
    Object.assign(insertionStyle,left)
  }
  doc.transact(()=>{
    if(revision&&end>start)recordCut(block,start,end,revision)
    rewriteBlock(block,[{start,end,value:change.addition}])
    if(change.addition)text.format(start,change.addition.length,{
      ...insertionStyle,revisionColor:revision?.color??null,revisionAuthor:revision?.name??null,
      revisionWriter:revision?.id??null,fdxRevisionId:null,
    })
  },editorOrigin)
  return true
}

