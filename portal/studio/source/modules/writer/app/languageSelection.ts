import type * as Y from 'yjs'
import {languagePassage} from './languageVersions'
import {orderedBlocks} from './model'

export type PassageSelection={id:string;language:string;text:string;start:number;end:number}
export type TextRange={start:number;end:number}
type Entry={selection:PassageSelection|null;listeners:Set<()=>void>}
const selections=new WeakMap<Y.Doc,Entry>()
function entry(doc:Y.Doc){
  let e=selections.get(doc)
  if(!e){e={selection:null,listeners:new Set()};selections.set(doc,e)}
  return e
}
export function watchLanguageSelection(doc:Y.Doc,listener:()=>void){
  const e=entry(doc);e.listeners.add(listener);return()=>{e.listeners.delete(listener)}
}
export const languageSelection=(doc:Y.Doc)=>entry(doc).selection
export function selectLanguageText(doc:Y.Doc,next:PassageSelection|null){
  const e=entry(doc),before=e.selection
  if(before===next||before&&next&&before.id===next.id&&before.language===next.language&&before.start===next.start&&before.end===next.end&&before.text===next.text)return
  e.selection=next;e.listeners.forEach(fn=>fn())
}
const segmenters=new Map<string,Intl.Segmenter>()
function wordBoundaries(text:string,lang:string){
  let segmenter=segmenters.get(lang)
  if(!segmenter){segmenter=new Intl.Segmenter(lang,{granularity:'word'});segmenters.set(lang,segmenter)}
  const offsets=new Set([0,text.length])
  for(const step of segmenter.segment(text)){offsets.add(step.index);offsets.add(step.index+step.segment.length)}
  return offsets
}
function exactPhrase(text:string,term:string,lang:string):TextRange|undefined{
  // A match must keep whole word boundaries, even in scripts without spaces.
  if(!term.trim())return
  const needle=term.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),boundaries=wordBoundaries(text,lang)
  for(const found of text.matchAll(new RegExp(needle,'giu'))){
    const start=found.index!,end=start+found[0].length
    if(boundaries.has(start)&&boundaries.has(end))return {start,end}
  }
}
export function pairedWord(doc:Y.Doc,selection:PassageSelection,other:string):TextRange|undefined{
  if(other===selection.language)return {start:selection.start,end:selection.end}
  const value=languagePassage(doc,selection.id,other),term=selection.text.trim()
  if(!value||!term)return
  const exact=exactPhrase(value,term,other)
  if(exact)return exact
  // A character cue or short independently translated passage can establish
  // the spelling of this word in the other language without guessing offsets.
  const normalize=(v:string)=>v.trim().normalize('NFC').toLowerCase()
  if(normalize(term)===normalize(languagePassage(doc,selection.id,selection.language)))return {start:0,end:value.length}
  const translations=new Set<string>()
  for(const b of orderedBlocks(doc)){
    const id=b.get('id'),source=languagePassage(doc,id,selection.language)
    if(normalize(source)!==normalize(term))continue
    const translated=languagePassage(doc,id,other).trim()
    if(translated)translations.add(translated)
  }
  const matches=[...translations].map(t=>exactPhrase(value,t,other)).filter((r):r is TextRange=>!!r)
  return matches.length===1?matches[0]:undefined
}
