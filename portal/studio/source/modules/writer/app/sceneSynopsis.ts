import type * as Y from 'yjs'
import {editorOrigin} from './model'
import {screenplayLayout,type Entry,type SceneSpan} from './sceneLayout'
import {writeField} from './treatments'
import {findSummaryDocument,matchSummarySection,summarySections} from './summaryDocuments'
import {beatNotes} from './sceneNames'
import {beatText} from './beatSheet'

export type DraftSource='Browser AI'|'Automatic synopsis'|'Script extract'|'Writer'|'Edited AI draft'|'Edited automatic synopsis'|'Edited extract'|'BG document'|'Beat sheet'
export type Synopsis={text:string;source:DraftSource}
type Passage={kind:'action'|'dialogue'|'summary';text:string;speaker:string}
type SceneMaterial={text:string;input:string;automatic:string;authored:string;extract:string}

function sentences(text:string):string[] {
  // Keep punctuation and quoted endings, including Bengali and Japanese stops.
  return (text.match(/[^.!?।。！？\n]+(?:[.!?।。！？]+[”’"')]*|$)/gu)||[text]).map(s=>s.trim()).filter(Boolean)
}
function shorten(text:string,limit:number) {
  const chars=Array.from(text)
  if(chars.length<=limit)return text
  let prefix=chars.slice(0,limit-1).join('')
  const boundary=prefix.search(/\s+\S*$/u)
  if(boundary>prefix.length*.55)prefix=prefix.slice(0,boundary)
  return prefix.trimEnd()+'…'
}
function readPassages(scene:SceneSpan) {
  const passages:Passage[]=[]
  let speaker=''
  function read(entry:Entry) {
    const text=entry.text.toString().replace(/\s+/gu,' ').trim()
    if(entry.type==='Character'){speaker=text.replace(/\s*\([^)]*\)\s*$/u,'').trim();return}
    if(!text)return
    if(entry.type==='Parenthetical'){passages.push({kind:'action',text,speaker:''});return}
    if(entry.type==='Dialogue'){passages.push({kind:'dialogue',text,speaker});return}
    speaker=''
    const fountain=entry.block.get('fountainKind')
    if(entry.type==='Summary'||fountain==='synopsis')passages.push({kind:'summary',text,speaker})
    else if(['Action','Shot','Stage Direction','Direction'].includes(entry.type)||(entry.type==='General'&&!fountain))passages.push({kind:'action',text,speaker})
  }
  for(const row of scene.rows){
    if('entry' in row)read(row.entry)
    else {for(const col of row.columns){speaker='';col.forEach(read)}speaker=''}
  }
  return passages
}

function automaticSynopsis(rows:Passage[]) {
  const names=[...new Set(rows.filter(r=>r.speaker).map(r=>r.speaker.toLocaleLowerCase()))]
  const beats:{text:string;kind:'action'|'dialogue';speaker:string;named:boolean;words:number;row:Passage}[]=[]
  const seen=new Set<string>()
  for(const row of rows) {
    if(row.kind==='summary')continue
    for(const sentence of sentences(row.text)){
      const text=row.kind==='action'?sentence.replace(/(\p{Lu}[\p{L}\p{M}'’-]*)\s*\(\d{1,2}\)/gu,'$1'):sentence
      const folded=text.toLocaleLowerCase(),words=text.split(/\s+/u).length
      if(seen.has(folded))continue
      seen.add(folded);beats.push({text,kind:row.kind,speaker:row.speaker,named:names.some(n=>folded.includes(n)),words,row})
    }
  }
  if(!beats.length)return rows.find(r=>r.kind==='summary')?.text||''
  const last=beats.length-1
  function score(index:number,closing:boolean) {
    const b=beats[index],position=index/Math.max(last,1)
    const content=b.words===1&&b.text.length<12?-3:b.words>2||b.text.length>18?1:0
    const turn=closing&&/\b(?:recognizes?|realizes?|discovers?|reveals?|admits?|refuses?|learns?|knows|disappears?|vanishes?|instead|but)\b/iu.test(b.text)?2:0
    return (b.kind==='action'?2:0)+(b.named&&!closing?3:0)+content+turn+(closing?position*5:(1-position)*3)
  }
  function best(from:number,to:number,closing:boolean) {
    let best=from
    for(let i=from+1;i<=to;i++)if(score(i,closing)>score(best,closing))best=i
    return best
  }
  const opening=best(0,Math.floor(last*.55),false)
  const chosen=[beats[opening]]
  if(opening<last){
    const ending=best(Math.max(opening+1,Math.ceil(last*.45)),last,true),end=beats[ending],previous=beats[ending-1]
    // Keep the referent when the decisive sentence relies on the preceding action.
    if(previous.row===end.row&&/\b(?:its|them|this|those|these)\b/iu.test(end.text)&&previous!==chosen[0])chosen[0]=previous
    if(previous.row===end.row&&/^then\s/iu.test(end.text)&&previous!==chosen[0]){
      chosen.push({...end,text:previous.text.replace(/[.!]+$/u,'')+', '+end.text[0].toLowerCase()+end.text.slice(1)})
    }else chosen.push(end)
  }
  const budget=chosen.length===1?230:132
  return chosen.map(b=>b.kind==='dialogue'?(b.speaker?b.speaker+' — ':'')+'“'+shorten(b.text,budget)+'”':shorten(b.text,budget)).join(' ')
}

// The layout creates fresh scene spans whenever a Yjs transaction changes the document.
const materialCache=new WeakMap<SceneSpan,SceneMaterial>()
export function sceneMaterial(scene:SceneSpan) {
  let value=materialCache.get(scene)
  if(value)return value
  const passages=readPassages(scene)
  const text=passages.map(r=>r.kind==='dialogue'?(r.speaker||'Dialogue')+': '+r.text:r.text).join('\n')
  const action=passages.filter(r=>r.kind==='action').flatMap(r=>sentences(r.text))
  // Keep the opening action in its original language and order. A writer's saved text takes priority.
  let extract=''
  for(const sentence of action){
    const next=extract?extract+' '+sentence:sentence
    if(next.length>265&&extract.length>=100)break
    extract=shorten(next,265)
    if(extract.length>=215)break
  }
  value={text,extract,input:[scene.heading,text].filter(Boolean).join('\n'),automatic:automaticSynopsis(passages),authored:passages.filter(r=>r.kind==='summary').map(r=>r.text).join(' ')}
  materialCache.set(scene,value)
  return value
}
export function editedSource(source:DraftSource):DraftSource {
  if(source==='Browser AI'||source==='Edited AI draft')return 'Edited AI draft'
  if(source==='Automatic synopsis'||source==='Edited automatic synopsis')return 'Edited automatic synopsis'
  if(source==='Script extract'||source==='Edited extract')return 'Edited extract'
  return 'Writer'
}
export function synopsisLabel(source:DraftSource) {
  if(source==='Browser AI')return 'AI-generated summary'
  if(source==='Edited AI draft')return 'Edited AI summary'
  return ''
}

export type ProjectSummarySource={kind:'script'}|{kind:'beat-notes'}|{kind:'beat-sheet'}|{kind:'document';documentId:string}
export type SummarySource={kind:'script'}|{kind:'beat-notes'}|{kind:'beat-sheet'}|{kind:'document';documentId:string;sectionId:string}
type SourceChoice=SummarySource|{kind:'project'}
type SummaryBinding={source:SourceChoice;follow:boolean}
const bindingsOf=(doc:Y.Doc)=>doc.getMap<SummaryBinding>('sceneSummaryBindings')
const settingsOf=(doc:Y.Doc)=>doc.getMap<ProjectSummarySource>('summarySettings')
export function projectSummarySource(doc:Y.Doc):ProjectSummarySource {
  return settingsOf(doc).get('source')??{kind:'script'}
}
export function setProjectSummarySource(doc:Y.Doc,source:ProjectSummarySource) {
  doc.transact(()=>settingsOf(doc).set('source',source),editorOrigin)
}
export function inheritsSummarySource(doc:Y.Doc,sceneId:string) {
  const binding=bindingsOf(doc).get(sceneId)
  return !binding||binding.source.kind==='project'
}
const sceneOrdinals=new WeakMap<SceneSpan[],Map<string,number>>()
function projectSourceForScene(doc:Y.Doc,sceneId:string):SummarySource {
  const source=projectSummarySource(doc)
  if(source.kind!=='document')return source
  const document=findSummaryDocument(doc,source.documentId)
  const scenes=screenplayLayout(doc).scenes
  let ordinals=sceneOrdinals.get(scenes)
  if(!ordinals){ordinals=new Map(scenes.map((scene,index)=>[scene.id,index]));sceneOrdinals.set(scenes,ordinals)}
  const ordinal=ordinals.get(sceneId)
  const match=document&&ordinal!==undefined?matchSummarySection(summarySections(document),scenes[ordinal],ordinal+1,scenes.length===1):undefined
  return {...source,sectionId:(match??(document?.treatment&&ordinal!==undefined?summarySections(document)[ordinal]:undefined))?.id??''}
}
export function savedSummary(doc:Y.Doc,sceneId:string):Synopsis|undefined {
  const value=doc.getMap('synopses').get(sceneId)
  if(value==null)return undefined
  const text=String(value),origin=doc.getMap<Synopsis>('sceneSummaryOrigins').get(sceneId)
  return {text,source:origin?(origin.text===text?origin.source:editedSource(origin.source)):'Writer'}
}
export function sceneSummaryBinding(doc:Y.Doc,sceneId:string):{source:SummarySource;follow:boolean} {
  const binding=bindingsOf(doc).get(sceneId)
  return {
    source:binding&&binding.source.kind!=='project'?binding.source:projectSourceForScene(doc,sceneId),
    follow:binding?.follow??!doc.getMap('synopses').has(sceneId)
  }
}
export function sourceSummary(doc:Y.Doc,scene:SceneSpan,source:SummarySource):Synopsis {
  if(source.kind==='beat-notes')return {text:beatNotes(doc,scene.id),source:'Writer'}
  if(source.kind==='beat-sheet')return {text:beatText(doc,scene.id).toString(),source:'Beat sheet'}
  if(source.kind==='document'){
    const document=findSummaryDocument(doc,source.documentId)
    const section=document&&summarySections(document).find(s=>s.id===source.sectionId)
    return {text:section?shorten(section.text.replace(/\s+/gu,' ').trim(),360):'',source:'BG document'}
  }
  const {authored,extract,automatic}=sceneMaterial(scene)
  return authored?{text:authored,source:'Writer'}:{text:extract||automatic,source:'Script extract'}
}
export function sceneSynopsis(doc:Y.Doc,scene:SceneSpan):Synopsis {
  const binding=sceneSummaryBinding(doc,scene.id)
  if(!binding.follow){
    const saved=savedSummary(doc,scene.id)
    if(saved)return saved
  }
  return sourceSummary(doc,scene,binding.source)
}
export function chooseSummarySource(doc:Y.Doc,sceneId:string,source:SourceChoice,follow=true) {
  doc.transact(()=>bindingsOf(doc).set(sceneId,{source,follow}),editorOrigin)
}
export function followSummarySource(doc:Y.Doc,sceneId:string,follow:boolean) {
  const source=bindingsOf(doc).get(sceneId)?.source??{kind:'project'}
  chooseSummarySource(doc,sceneId,source,follow)
}
export function writeSceneSynopsis(doc:Y.Doc,sceneId:string,text:string,draft?:Synopsis) {
  doc.transact(()=>{
    const binding=sceneSummaryBinding(doc,sceneId)
    if(binding.follow)followSummarySource(doc,sceneId,false)
    writeField(doc.getMap('synopses'),sceneId,text)
    const origins=doc.getMap<Synopsis>('sceneSummaryOrigins')
    if(draft?.text&&text)origins.set(sceneId,{text,source:draft.text===text?draft.source:editedSource(draft.source)})
    else if(!text||draft||binding.follow)origins.delete(sceneId)
  },editorOrigin)
}
