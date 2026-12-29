import type * as Y from 'yjs'

// Keep string-valued cells readable by older clients, including edits arriving after a rename.
export const cleanChoice=(label:string)=>label.trim().replace(/\s+/g,' ').slice(0,160)
const normalized=(name:string)=>cleanChoice(name).toLocaleLowerCase()
const entryKey=(field:string,name:string)=>JSON.stringify([field,normalized(name)])
const aliases=(doc:Y.Doc)=>doc.getMap<string>('productionChoiceLabels')
const colors=(doc:Y.Doc)=>doc.getMap<string>('productionChoiceColors')
const usedChoices=(doc:Y.Doc)=>doc.getMap<string>('productionUsedChoices')

export function choiceName(doc:Y.Doc,field:string,raw:string){
  let name=raw
  const seen=new Set<string>()
  while(name){
    const key=entryKey(field,name),next=aliases(doc).get(key)
    if(next===undefined||normalized(next)===normalized(name)){
      if(field!=='Stage'||normalized(name)!=='final')return next??name
      name='Done'
      continue
    }
    if(seen.has(key))return name
    seen.add(key);name=next
  }
  return ''
}
// Keep old free-text assignees and imported options available after the final cell using them changes.
export function rememberChoice(doc:Y.Doc,field:string,value:string){
  const name=choiceName(doc,field,value),key=entryKey(field,name)
  if(name&&!usedChoices(doc).has(key))usedChoices(doc).set(key,name)
}
export function registeredChoices(doc:Y.Doc,field:string){
  const result=new Set<string>()
  for(const source of [usedChoices(doc),aliases(doc)])for(const [key,value] of source){
    const [scope]=JSON.parse(key)
    if(scope===field&&value){const current=choiceName(doc,field,value);if(current)result.add(current)}
  }
  return [...result]
}
export function registerChoice(doc:Y.Doc,field:string,label:string){
  const name=cleanChoice(label)
  if(name)aliases(doc).set(entryKey(field,name),name)
  return name
}
export function relabelChoice(doc:Y.Doc,field:string,previous:string,next:string){
  const list=aliases(doc),key=entryKey(field,previous),links=[key]
  for(const [k,value] of list){
    const [scope]=JSON.parse(k)
    if(scope===field&&normalized(choiceName(doc,field,value))===normalized(previous))links.push(k)
  }
  const oldColor=colors(doc).get(key)
  if(next&&oldColor)colors(doc).set(entryKey(field,next),oldColor)
  if(!next||entryKey(field,next)!==key)colors(doc).delete(key)
  for(const k of links)list.set(k,next)
  if(next)registerChoice(doc,field,next)
}
export const optionSwatches=['#4f926e','#d29332','#4b83c3','#9c6abd','#b35f78','#48959a','#727f88']
export function optionColor(doc:Y.Doc,field:string,label:string){
  const current=choiceName(doc,field,label)
  const saved=colors(doc).get(entryKey(field,current))||(field==='Stage'&&current&&current===choiceName(doc,field,'Final')?colors(doc).get(entryKey(field,'Final')):undefined)
  if(saved&&/^#[0-9a-f]{6}$/i.test(saved))return saved
  if(!label)return '#9aa59c'
  if(field==='Stage'&&normalized(current)==='library')return '#27834e'
  if(field==='Stage'&&normalized(current)==='done')return '#26726d'
  if(field==='Stage'&&normalized(current)==='concept')return '#75469a'
  let hash=0
  for(const ch of normalized(label))hash=(Math.imul(hash,31)+ch.codePointAt(0)!)>>>0
  return optionSwatches[hash%optionSwatches.length]
}
export function setOptionColor(doc:Y.Doc,field:string,label:string,color:string){
  if(/^#[0-9a-f]{6}$/i.test(color))colors(doc).set(entryKey(field,label),color.toLowerCase())
}
