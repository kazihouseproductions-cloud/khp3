import * as Y from 'yjs'
import {editorOrigin,orderedBlocks,type ScriptBlock} from './model'
import {resolvePassageChange} from './passageEdits'
import {writableDiscussion} from './threadActors'

export const languageScopes=[
  {id:'all',name:'Whole script'},{id:'directions',name:'Stage directions'},
  {id:'dialogue',name:'Dialogue only'},{id:'dialogueCues',name:'Dialogue and character cues'},
] as const
export type LanguageScope=typeof languageScopes[number]['id']
export type LanguageView='inline'|'side'|'replace'|'dual'
export type LanguageDisplay={language:string;view:LanguageView}
export type VersionOption={code:string;name:string}
const names=new Intl.DisplayNames(['en'],{type:'language'})
export function languageName(code:string){try{return code==='bn'?'Bangla (বাংলা)':names.of(code)||code}catch{return code}}
const common='aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt pt-BR qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl fil tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zh-Hans zh-Hant zu'.split(' ')
export const commonLanguages:VersionOption[]=common.map(code=>({code,name:languageName(code)})).sort((a,b)=>a.name.localeCompare(b.name))
const nameCodes=new Map(commonLanguages.map(l=>[l.name.toLowerCase(),l.code]))
const knownCodes=new Map(commonLanguages.map(l=>[l.code.toLowerCase(),l.code]))
export function parseLanguage(raw:string):string{
  const value=raw.trim(),lower=value.toLowerCase()
  if(['bangla','bengali','বাংলা'].includes(lower))return 'bn'
  const match=knownCodes.get(lower)||nameCodes.get(lower)
  if(match)return match
  if(!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(value))return ''
  try{return Intl.getCanonicalLocales(value)[0]||''}catch{return ''}
}
export const originalLanguage=(d:Y.Doc)=>parseLanguage(String(d.getMap('meta').get('originalLanguage')||'en'))||'en'
const versions=(d:Y.Doc)=>d.getMap<LanguageScope>('languageVersions')
export function languageOptions(d:Y.Doc):VersionOption[]{
  const source=originalLanguage(d)
  return [source,...[...versions(d).keys()].filter(code=>code!==source&&parseLanguage(code)===code).sort((a,b)=>languageName(a).localeCompare(languageName(b)))].map(code=>({code,name:languageName(code)}))
}
const languageInk=['#285878','#784c7b','#27665a','#804925','#655087']
const hex=/^#[0-9a-f]{6}$/i
export function languageColor(doc:Y.Doc,code:string){
  const saved=doc.getMap<string>('languageColors').get(code)
  if(typeof saved==='string'&&hex.test(saved))return saved
  if(code===originalLanguage(doc))return '#252b29'
  let index=0
  for(const char of code)index=(index*31+char.charCodeAt(0))>>>0
  return languageInk[index%languageInk.length]
}
export function setLanguageColor(doc:Y.Doc,code:string,color:string){
  if(!writableDiscussion(doc)||!hex.test(color)||!languageOptions(doc).some(l=>l.code===code))return
  doc.transact(()=>doc.getMap<string>('languageColors').set(code,color.toLowerCase()),editorOrigin)
}
export function setOriginalLanguage(d:Y.Doc,input:string){
  if(!writableDiscussion(d))return 'Editing is unavailable.'
  const code=parseLanguage(input)
  if(!code)return 'Choose a language name or enter a language code.'
  if(code===originalLanguage(d))return ''
  if(versions(d).has(code))return 'That language already has a translation in this project.'
  d.transact(()=>d.getMap('meta').set('originalLanguage',code),editorOrigin)
  return ''
}
export function addLanguageVersion(d:Y.Doc,input:string,scope:LanguageScope='all'){
  if(!writableDiscussion(d))return 'Editing is unavailable.'
  const code=parseLanguage(input)
  if(!code)return 'Choose a language name or enter a language code.'
  if(code===originalLanguage(d))return 'Choose a language different from the original.'
  if(!versions(d).has(code))d.transact(()=>versions(d).set(code,scope),editorOrigin)
  return ''
}
export const languageScope=(doc:Y.Doc,code:string):LanguageScope=>versions(doc).get(code)||'all'
export function setLanguageScope(doc:Y.Doc,code:string,scope:LanguageScope){
  if(writableDiscussion(doc)&&versions(doc).has(code)&&languageScopes.some(s=>s.id===scope))doc.transact(()=>versions(doc).set(code,scope),editorOrigin)
}
export function inLanguageScope(type:string,scope:LanguageScope){
  if(scope==='dialogue')return type==='Dialogue'
  if(scope==='dialogueCues')return type==='Dialogue'||type==='Character'
  if(scope==='directions')return ['Action','Scene Heading','Parenthetical','Shot','Transition','General'].includes(type)
  return true
}
const passageCache=new WeakMap<Y.Doc,{blocks?:Map<string,ScriptBlock>}>()
export function languageBlock(d:Y.Doc,id:string){
  let cache=passageCache.get(d)
  if(!cache){
    const entry:{blocks?:Map<string,ScriptBlock>}={}
    d.on('beforeObserverCalls',(tx:Y.Transaction)=>{if(tx.changed.size)entry.blocks=undefined})
    passageCache.set(d,entry);cache=entry
  }
  cache.blocks??=new Map(orderedBlocks(d).map(b=>[b.get('id'),b]))
  return cache.blocks.get(id)
}
// Deterministically addressed shared texts merge even when two offline writers
// enter the first translation of the same paragraph before reconnecting.
export function translationText(d:Y.Doc,id:string,code:string,create=false):Y.Text|undefined{
  const key='translation:'+JSON.stringify([code,id])
  return create||d.share.has(key)?d.getText(key):undefined
}
export function languagePassage(d:Y.Doc,id:string,language:string){
  const block=languageBlock(d,id)
  if(!block)return ''
  if(!versions(d).has(language)||language===originalLanguage(d)||!inLanguageScope(block.get('type'),languageScope(d,language)))return block.get('text').toString()
  return translationText(d,id,language)?.toString()||''
}
export function writeTranslation(d:Y.Doc,id:string,code:string,before:string,next:string,positions?:Y.RelativePosition[]){
  const block=languageBlock(d,id)
  if(!writableDiscussion(d)||!block||!versions(d).has(code)||code===originalLanguage(d)||!inLanguageScope(block.get('type'),languageScope(d,code)))return false
  const text=translationText(d,id,code,true)!
  if(text.toString()===next)return true
  const change=resolvePassageChange(text,before,next,positions)
  if(!change)return false
  d.transact(()=>{
    if(change.end>change.start)text.delete(change.start,change.end-change.start)
    if(change.addition)text.insert(change.start,change.addition)
  },editorOrigin)
  return true
}

export function writingText(block:ScriptBlock,language?:string):Y.Text {
  const doc=block.doc
  if(doc&&language&&versions(doc).has(language)&&inLanguageScope(block.get('type'),languageScope(doc,language)))
    return translationText(doc,String(block.get('id')),language,true)!
  return block.get('text')
}
// Text helpers can operate on a language passage while retaining the shared paragraph identity.
export function passageBlock(block:ScriptBlock,text:Y.Text):ScriptBlock {
  if(block.get('text')===text)return block
  return new Proxy(block,{get(target,key){
    if(key==='get')return (name:string)=>name==='text'?text:target.get(name)
    const value=Reflect.get(target,key,target)
    return typeof value==='function'?value.bind(target):value
  }})
}
