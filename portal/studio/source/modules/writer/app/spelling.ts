import * as Y from 'yjs'
import {catalog,removedEntries} from './catalog'
import {anchorText,assetsOf,resolveAssetAnchor,type AssetAnchor} from './assets'
import {editorOrigin,orderedBlocks,type ScriptBlock} from './model'
import {rewriteBlock} from './blockText'
import {attributed,recordCut,type Revision} from './revisions'

export type SpellBook={words:Map<string,number>;buckets:Map<number,string[]>}
export const spellingTokens=(s:string)=>s.matchAll(/\p{L}[\p{L}\p{M}\u200c\u200d]*(?:['’]\p{L}[\p{L}\p{M}\u200c\u200d]*)*/gu)
export function isSpellingOccurrence(text:string,start:number,end:number,word:string){
  if(!word||text.slice(start,end)!==word)return false
  for(const token of spellingTokens(text)){
    if(token.index>start)return false
    if(token.index===start)return token[0]===word
  }
  return false
}
const fold=(s:string)=>s.normalize('NFC').replaceAll('’',"'").toLocaleLowerCase()
const terms=(doc:Y.Doc)=>doc.getMap<boolean>('learnedSpelling')
export function learnWord(doc:Y.Doc,word:string){
  const name=fold(word.trim())
  if(!name||name.length>100||terms(doc).has(name))return
  doc.transact(()=>terms(doc).set(name,true),editorOrigin)
}
function readProjectWords(doc:Y.Doc){
  const known=new Set<string>(["cont'd",'int','ext','sfx','vfx','vo','oc','os','broll','bg','pov','adr','animatic','storyboard','previs','foley','screenplay'])
  const add=(s:string)=>{for(const match of spellingTokens(s))known.add(fold(match[0]))}
  for(const k of terms(doc).keys())add(k)
  for(const kind of ['Character','Location'] as const)for(const item of catalog(doc,kind))if(!removedEntries(doc,kind).has(item.key))add(item.name)
  for(const cast of assetsOf(doc).cast.values())for(const person of cast.values())add(person.name)
  for(const [name] of doc.getMap<string>('propTerms'))add(name)
  for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags'))add(String(tag.get('name')||''))
  return known
}
type IgnoredOccurrence={id:string;end:number}
type IgnoreIndex=Map<string,Map<number,IgnoredOccurrence>>
type SpellingCache={words?:Set<string>;ignored?:IgnoreIndex}
const projectCache=new WeakMap<Y.Doc,SpellingCache>()
function cached(doc:Y.Doc){
  let entry=projectCache.get(doc)
  if(!entry){
    const item:SpellingCache={};entry=item;projectCache.set(doc,item)
    doc.on('beforeObserverCalls',(transaction:Y.Transaction)=>{
      if(transaction.changed.size){item.words=undefined;item.ignored=undefined}
    })
  }
  return entry
}
export function projectWords(doc:Y.Doc){
  return cached(doc).words ||= readProjectWords(doc)
}
const ignoresOf=(doc:Y.Doc)=>doc.getMap<AssetAnchor>('ignoredSpellingOccurrences')
function ignoreIndex(doc:Y.Doc){
  const cache=cached(doc)
  if(cache.ignored)return cache.ignored
  const index:IgnoreIndex=new Map(),store=ignoresOf(doc)
  if(store.size){
    // Keep an ignore attached as surrounding text moves, and check a changed spelling again.
    const lines=new Map<string,string>()
    const blocks=new Map(orderedBlocks(doc).map(block=>[block.get('id'),block]))
    for(const [id,anchor] of store){
      const block=anchor&&blocks.get(anchor.blockId),range=block&&resolveAssetAnchor(doc,block,anchor)
      if(!range)continue
      let line=lines.get(anchor.blockId)
      if(line===undefined){line=block.get('text').toString();lines.set(anchor.blockId,line)}
      if(line.slice(range.start,range.end)!==anchor.quote)continue
      const positions=index.get(anchor.blockId)||new Map<number,IgnoredOccurrence>()
      positions.set(range.start,{id,end:range.end});index.set(anchor.blockId,positions)
    }
  }
  cache.ignored=index
  return index
}
export function ignoredSpellingAt(doc:Y.Doc,blockId:string,start:number,end:number){
  const occurrence=ignoreIndex(doc).get(blockId)?.get(start)
  return occurrence?.end===end?occurrence.id:undefined
}
export function setSpellingIgnored(block:ScriptBlock,start:number,end:number,word:string,ignore:boolean){
  const doc=block.doc
  if(!doc||!isSpellingOccurrence(block.get('text').toString(),start,end,word))return false
  const found=ignoredSpellingAt(doc,block.get('id'),start,end)
  if(Boolean(found)===ignore)return false
  const anchor=anchorText(block,start,end)
  if(!anchor)return false
  const store=ignoresOf(doc)
  doc.transact(()=>{
    if(found)store.delete(found)
    else store.set(JSON.stringify([anchor.blockId,anchor.from.item,anchor.to.item]),anchor)
  },editorOrigin)
  return true
}
export function acceptedSpellingRanges(block:ScriptBlock,known:Set<string>){
  const ignored=block.doc&&ignoreIndex(block.doc).get(block.get('id'))
  return [...spellingTokens(block.get('text').toString())].flatMap(token=>{
    const start=token.index,end=start+token[0].length
    return learnedToken(token[0],known)||ignored?.get(start)?.end===end?[{start,end}]:[]
  })
}
export function markAcceptedSpellings(root:HTMLElement,block:ScriptBlock){
  if(!block.doc||!root.spellcheck&&root.getAttribute('spellcheck')!=='true')return
  const ranges=acceptedSpellingRanges(block,projectWords(block.doc))
  if(!ranges.length)return
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes:Text[]=[]
  while(walker.nextNode())nodes.push(walker.currentNode as Text)
  let offset=0,idx=0
  for(const node of nodes){
    const old=node.data,length=old.length,end=offset+length
    while(idx<ranges.length&&ranges[idx].end<=offset)idx++
    if(idx<ranges.length&&ranges[idx].start<end){
      const fragment=document.createDocumentFragment();let pos=0
      for(let i=idx;i<ranges.length&&ranges[i].start<end;i++){
        const a=Math.max(0,ranges[i].start-offset),b=Math.min(length,ranges[i].end-offset)
        if(b<=a)continue
        if(a>pos)fragment.append(old.slice(pos,a))
        const term=document.createElement('span');term.setAttribute('spellcheck','false');term.textContent=old.slice(a,b);fragment.append(term)
        pos=b
      }
      if(pos<length)fragment.append(old.slice(pos))
      node.replaceWith(fragment)
    }
    offset=end
  }
}
// The dictionary is front-coded by common prefix length and entry kind
// (regular, proper name, or accepted without a suggestion).
export function decodeSpellBook(data:string):SpellBook{
  const words=new Map<string,number>(),buckets=new Map<number,string[]>()
  let previous=''
  for(const line of data.split('\n')){
    if(line.length<3)continue
    const prefix=parseInt(line[0],36),kind=Number(line[1])
    if(!Number.isFinite(prefix)||kind<0||kind>2)continue
    const word=previous.slice(0,prefix)+line.slice(2)
    previous=word;words.set(word,kind)
    if(kind===0){const list=buckets.get(word.length)||[];list.push(word);buckets.set(word.length,list)}
  }
  return {words,buckets}
}
let pending:Promise<SpellBook|null>|null=null
export function loadSpellBook(){
  // No licensed dictionary is packaged in the protected Portal. Let the
  // editor retain browser spellcheck without requesting a preview route.
  if(process.env.KHP_AUTH)return Promise.resolve(null)
  if(!pending)pending=fetch('/spelling/en-us.txt').then(r=>{if(!r.ok)throw Error();return r.text()}).then(decodeSpellBook).catch(()=>{pending=null;return null})
  return pending
}
export function learnedToken(input:string,known:Set<string>){
  const w=fold(input)
  return known.has(w)||w.endsWith("'s")&&known.has(w.slice(0,-2))
}
export function misspelt(word:string,dict:SpellBook|null,known:Set<string>){
  if(!dict||word.length<2||word.length>55||!/^[A-Za-z]+(?:['’][A-Za-z]+)*$/.test(word)||learnedToken(word,known))return false
  const k=dict.words.get(fold(word))
  return k===undefined || k===1&&word===word.toLowerCase()
}
const familiar:Record<string,string>={teh:'the',hte:'the',adn:'and',thier:'their',recieve:'receive',recieved:'received',wierd:'weird',definately:'definitely',seperate:'separate',seperately:'separately',alot:'a lot',writting:'writing',charcter:'character',beleive:'believe',suprise:'surprise',occurence:'occurrence',tommorow:'tomorrow',throug:'through',wich:'which',diologue:'dialogue',freind:'friend',becuase:'because',scence:'scene',walkig:'walking',runing:'running',adress:'address'}
function distance(a:string,b:string,limit:number){
  if(Math.abs(a.length-b.length)>limit)return limit+1
  let older:number[]=[],prior=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){
    const row=[i];let low=i
    for(let j=1;j<=b.length;j++){
      let d=Math.min(prior[j]+1,row[j-1]+1,prior[j-1]+Number(a[i-1]!==b[j-1]))
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d=Math.min(d,older[j-2]+1)
      row[j]=d;low=Math.min(low,d)
    }
    if(low>limit)return limit+1
    older=prior;prior=row
  }
  return prior[b.length]
}
function matchCase(word:string,original:string){
  if(original===original.toUpperCase())return word.toUpperCase()
  if(original[0]===original[0].toUpperCase())return word[0].toUpperCase()+word.slice(1)
  return word
}
export function suggestions(input:string,dict:SpellBook|null,known:Set<string>){
  const word=fold(input)
  if(!dict||!misspelt(input,dict,known))return []
  const scores=new Map<string,number>()
  const accept=(candidate:string,base:number)=>{
    if(!candidate||candidate===word||(!known.has(candidate)&&dict.words.get(candidate)!==0))return
    const score=base+(word[0]===candidate[0]?0:2)+(word.at(-1)===candidate.at(-1)?0:1)+Math.abs(candidate.length-word.length)*.3
    scores.set(candidate,Math.min(score,scores.get(candidate)??Infinity))
  }
  if(familiar[word])scores.set(familiar[word],-100)
  for(const w of known)if(Math.abs(w.length-word.length)<=2){const d=distance(word,w,2);if(d<3)accept(w,d*10-2)}
  for(let i=0;i<=word.length;i++){
    const before=word.slice(0,i),after=word.slice(i)
    if(i<word.length)accept(before+after.slice(1),10)
    if(i+1<word.length)accept(before+after[1]+after[0]+after.slice(2),9)
    for(const ch of 'abcdefghijklmnopqrstuvwxyz'){
      accept(before+ch+after,10)
      if(i<word.length)accept(before+ch+after.slice(1),10)
    }
  }
  if(scores.size<4&&word.length<=22){
    for(let len=word.length-2;len<=word.length+2;len++)for(const w of dict.buckets.get(len)||[]){
      if(w[0]!==word[0]&&w.slice(-2)!==word.slice(-2))continue
      if(distance(word,w,2)<=2)accept(w,20)
    }
  }
  return [...scores].sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).slice(0,4).map(([w])=>matchCase(w,input))
}
export function correctWord(block:ScriptBlock,start:number,end:number,before:string,after:string,revision?:Revision){
  const text=block.get('text'),doc=block.doc
  if(!doc||text.toString().slice(start,end)!==before||!after)return false
  doc.transact(()=>{
    if(revision)recordCut(block,start,end,revision)
    rewriteBlock(block,[{start,end,value:after}])
    if(revision)text.format(start,after.length,attributed({},revision))
  },editorOrigin)
  return true
}

