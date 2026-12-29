import type * as Y from 'yjs'
import {breakdownCategory,normalizedName} from './catalog'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'

export const symbolPresets=[
  ['🎭','Theater masks'],['📦','Box'],['📍','Pin'],['🎨','Paint palette'],['🧵','Thread'],
  ['🎥','Movie camera'],['🎬','Clapperboard'],['🎙️','Microphone'],['💡','Light bulb'],['🔧','Wrench'],
] as const

const picture='(?:\\p{Extended_Pictographic}[\\uFE0E\\uFE0F]?\\p{Emoji_Modifier}?(?:[\\u{E0020}-\\u{E007E}]+\\u{E007F})?)'
const emojiPattern=new RegExp('^(?:'+picture+'(?:\\u200D'+picture+')*|\\p{Regional_Indicator}{2}|[0-9#*]\\uFE0F?\\u20E3)$','u')
export const isSymbolEmoji=(value:string)=>value.length<=64&&emojiPattern.test(value)
export const isSymbolImage=(value:string)=>value.length<=128*1024&&/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/u.test(value)

export function departmentSymbolKey(category:string){
  const key=normalizedName(breakdownCategory(category))
  return key==='DREAM BOARD'?'@VIEW/DREAM':key
}
// A department can appear on hundreds of cards; validate a shared image only
// once per value rather than scanning its base64 on every screen render.
const cache=new WeakMap<Y.Map<unknown>,Map<string,{raw:string;symbol:string|null}>>()
export function symbolValue(map:Y.Map<unknown>|undefined,key:string):string|null{
  if(!map)return null
  const raw=map.get(key)
  let entries=cache.get(map)
  if(typeof raw!=='string'){entries?.delete(key);return null}
  if(!entries){entries=new Map();cache.set(map,entries)}
  const previous=entries.get(key)
  if(previous?.raw===raw)return previous.symbol
  const symbol=isSymbolEmoji(raw)||isSymbolImage(raw)?raw:null
  entries.set(key,{raw,symbol})
  return symbol
}
export function departmentSymbol(doc:Y.Doc,category:string){
  return symbolValue(doc.getMap('departmentSymbols'),departmentSymbolKey(category))
}
export function saveSymbol(doc:Y.Doc,symbols:Y.Map<unknown>|undefined,key:string,value:string|null){
  if(!writableDiscussion(doc)||!symbols||!key||value!==null&&!isSymbolEmoji(value)&&!isSymbolImage(value))return false
  if((symbols.get(key)??null)!==value)doc.transact(()=>{if(value===null)symbols.delete(key);else symbols.set(key,value)},editorOrigin)
  return true
}

export function setDepartmentSymbol(doc:Y.Doc,category:string,value:string|null){
  return saveSymbol(doc,doc.getMap('departmentSymbols'),departmentSymbolKey(category),value)
}
