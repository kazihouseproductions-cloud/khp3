import type * as Y from 'yjs'
import {headingPrefix,parseSceneHeading} from './catalog'
import type {SceneSpan} from './sceneLayout'
import {fieldText,orderedTreatmentRows,referencesOf,treatmentScenes,treatmentsOf,type TreatmentRow} from './treatments'

export type SummaryDocument={id:string;title:string;row:TreatmentRow;treatment:boolean}
export type SummarySection={id:string;title:string;text:string;number?:string}

export function summaryDocuments(doc:Y.Doc):SummaryDocument[] {
  const treatments=orderedTreatmentRows(treatmentsOf(doc)).map(([id,row])=>({id,title:fieldText(row,'title')||'Untitled treatment',row,treatment:true}))
  const documents=orderedTreatmentRows(referencesOf(doc)).filter(([,row])=>!row.get('kind')&&row.has('body')).map(([id,row])=>({id,title:fieldText(row,'title')||'Untitled document',row,treatment:false}))
  return [...treatments,...documents]
}

export function findSummaryDocument(doc:Y.Doc,id:string):SummaryDocument|undefined {
  const treatment=treatmentsOf(doc).get(id),row=treatment||referencesOf(doc).get(id)
  if(!row||(!treatment&&(row.get('kind')||!row.has('body'))))return undefined
  return {id,title:fieldText(row,'title'),row,treatment:!!treatment}
}

const normalized=(title:string)=>title.normalize('NFKC').toLocaleUpperCase().replace(/[\p{P}\p{Z}\s]+/gu,' ').trim()
const sceneNumber=/^(?:SCENE|SC\.?|দৃশ্য)\s*(?:NO\.?\s*)?[#.]?\s*([\p{N}]+[A-Z]?)(?![\p{L}\p{N}])\s*(?:[.\-–—:)]\s*)?/iu
const numericSlug=/^(\d+[A-Z]?)[.)\s-]+(?=(?:INT|EXT|INTERIOR|EXTERIOR|I\/E)\b)/iu
function readHeading(line:string) {
  const title=line.replace(/^#{1,6}\s+/u,'').trim()
  const numbered=title.match(sceneNumber)||title.match(numericSlug)
  if(numbered)return {number:numbered[1],title:title.slice(numbered[0].length).trim()||numbered[0].trim()}
  if(headingPrefix(title))return {number:'',title}
  return null
}
function sectionText(raw:string) {
  const lines=raw.trim().split(/\n/u)
  const summary=lines.findIndex(l=>/^\s*(?:summary|synopsis|সারাংশ)\s*[:：]/iu.test(l))
  if(summary<0)return raw.trim()
  const first=lines[summary].replace(/^\s*(?:summary|synopsis|সারাংশ)\s*[:：]\s*/iu,'')
  const rest:string[]=[]
  for(const line of lines.slice(summary+1)){
    if(!line.trim()&&!(first||rest.length))continue
    if(!line.trim()||/^\s*[\p{L}][\p{L} &'’-]{0,25}\s*[:：]/u.test(line))break
    rest.push(line.trim())
  }
  return [first,...rest].filter(Boolean).join(' ')
}
function textSections(body:string):SummarySection[] {
  const sections:SummarySection[]=[],seen=new Map<string,number>()
  let current:SummarySection|undefined
  for(const line of body.replace(/\r\n?/gu,'\n').split('\n')){
    const h=readHeading(line)
    if(h){
      const key=h.number?'n:'+h.number:'h:'+normalized(h.title),occurrence=seen.get(key)||0
      seen.set(key,occurrence+1)
      current={id:JSON.stringify([key,occurrence]),title:line.trim(),number:h.number,text:''}
      sections.push(current)
    }else if(current)current.text+=line+'\n'
  }
  if(!sections.length)return [{id:'body',title:'Document text',text:sectionText(body)}]
  return sections.map(s=>({...s,text:sectionText(s.text)}))
}
function readSections(source:SummaryDocument):SummarySection[] {
  if(!source.treatment)return textSections(fieldText(source.row,'body'))
  const rows=treatmentScenes(source.row)
  const sections=rows?orderedTreatmentRows(rows).map(([id,row],index)=>{
    const title=fieldText(row,'title'),number=readHeading(title)?.number
    return {id,title:title||'Scene '+(index+1),number:number||'',text:fieldText(row,'synopsis').trim()}
  }):[]
  if(!sections.length&&fieldText(source.row,'overview').trim())return textSections(fieldText(source.row,'overview'))
  return sections
}
const sectionCache=new WeakMap<TreatmentRow,{sections?:SummarySection[]}>()
export function summarySections(source:SummaryDocument) {
  let entry=sectionCache.get(source.row)
  if(!entry){
    const cache:{sections?:SummarySection[]}={}
    source.row.observeDeep(()=>{cache.sections=undefined})
    sectionCache.set(source.row,cache)
    entry=cache
  }
  return entry.sections??=readSections(source)
}
// A project source can be rendered in hundreds of sheet cells at once.
type SectionLookup=Map<string,SummarySection|null>
const lookupCache=new WeakMap<SummarySection[],{headings:SectionLookup;numbers:SectionLookup;locations:SectionLookup}>()
function sectionLookup(sections:SummarySection[]){
  const previous=lookupCache.get(sections)
  if(previous)return previous
  const headings:SectionLookup=new Map(),numbers:SectionLookup=new Map(),locations:SectionLookup=new Map()
  function add(lookup:SectionLookup,key:string,section:SummarySection){
    if(key)lookup.set(key,lookup.has(key)?null:section)
  }
  for(const section of sections){
    const title=section.title.replace(sceneNumber,'').replace(numericSlug,'').trim()
    add(headings,normalized(title),section)
    add(numbers,(section.number||'').toLocaleUpperCase(),section)
    add(locations,normalized(parseSceneHeading(title).location),section)
  }
  const lookup={headings,numbers,locations}
  lookupCache.set(sections,lookup)
  return lookup
}
export function matchSummarySection(sections:SummarySection[],scene:SceneSpan,ordinal:number,allowSingle=true) {
  const lookup=sectionLookup(sections)
  return lookup.headings.get(normalized(scene.heading))
    ||lookup.numbers.get((scene.number||String(ordinal)).toLocaleUpperCase())
    ||lookup.locations.get(normalized(parseSceneHeading(scene.heading).location))
    ||(allowSingle&&sections.length===1?sections[0]:undefined)
}
