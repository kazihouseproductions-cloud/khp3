import * as Y from 'yjs'
import { editorOrigin } from './model'
import { writeDocument, type DocumentContent } from './documentRichText'

export type TreatmentRow = Y.Map<unknown>
type Rows = Y.Map<TreatmentRow>
export const treatmentsOf = (doc: Y.Doc) => doc.getMap<TreatmentRow>('treatmentDocuments')
export const documentTemplatesOf = (doc:Y.Doc)=>doc.getMap<TreatmentRow>('savedDocumentTemplates')
export const referencesOf = (doc: Y.Doc) => doc.getMap<TreatmentRow>('referenceDocuments')
export function addReference(doc: Y.Doc, title: string, content?: DocumentContent) {
  const id = crypto.randomUUID(), store = referencesOf(doc), row = new Y.Map<unknown>(), body = new Y.Text()
  doc.transact(() => {
    row.set('title', new Y.Text(title.trim() || 'Untitled reference'))
    row.set('rank', lastRank(store) + 1024)
    row.set('body', body); store.set(id, row)
    if (content) writeDocument(body, content)
  }, editorOrigin)
  return id
}
export const treatmentScenes = (document: TreatmentRow) => document.get('scenes') as Rows
export const fieldText = (row: TreatmentRow, name: string) => String(row.get(name) ?? '')
export const orderedTreatmentRows = (rows: Rows) => [...rows.entries()].sort(([id, a], [other, b]) =>
  Number(a.get('rank')) - Number(b.get('rank')) || id.localeCompare(other))
const templates: Record<string, string[]> = {
  'Blank treatment': [],
  'Three-act treatment': ['Setup', 'Confrontation', 'Resolution'],
  'Story Circle treatment': ['You', 'Need', 'Go', 'Search', 'Find', 'Take', 'Return', 'Change'],
  'Television episode': ['Teaser', 'Act one', 'Act two', 'Act three', 'Tag'],
}
export const treatmentTemplates = Object.keys(templates)

function cloneText(value: unknown) {
  if (!(value instanceof Y.Text)) return new Y.Text(String(value ?? ''))
  const copy = value.clone()
  for (const [key, item] of Object.entries(value.getAttributes())) copy.setAttribute(key, item)
  return copy
}
function makeScene(title: string, synopsis: string, rank: number) {
  const row = new Y.Map<unknown>()
  row.set('title', new Y.Text(title)); row.set('synopsis', new Y.Text(synopsis)); row.set('rank', rank)
  return row
}
function lastRank(rows: Rows) {
  return Number(orderedTreatmentRows(rows).at(-1)?.[1].get('rank') || 0)
}
export function addTreatment(doc: Y.Doc, title: string, template = 'Blank treatment') {
  const store = treatmentsOf(doc), document = new Y.Map<unknown>(), scenes = new Y.Map<TreatmentRow>()
  const source = store.get(template)||documentTemplatesOf(doc).get(template), id = crypto.randomUUID()
  doc.transact(() => {
    document.set('title', new Y.Text(title.trim() || 'Untitled treatment'))
    document.set('overview', cloneText(source?.get('overview')))
    document.set('scenes', scenes); document.set('rank', lastRank(store) + 1024)
    store.set(id, document)
    if (source) {
      copyScenes(source,scenes)
    } else (templates[template] || []).forEach((heading, index) =>
      scenes.set(crypto.randomUUID(), makeScene(heading, '', (index + 1) * 1024)))
  }, editorOrigin)
  return id
}
function copyScenes(source:TreatmentRow,scenes:Rows){
  for(const [,s] of orderedTreatmentRows(treatmentScenes(source))){
    const entry=new Y.Map<unknown>()
    entry.set('rank',Number(s.get('rank')))
    for(const key of ['title','synopsis','info'])if(key!=='info'||s.has(key))entry.set(key,cloneText(s.get(key)))
    if(s.has('color'))entry.set('color',s.get('color'))
    scenes.set(crypto.randomUUID(),entry)
  }
}
export function saveDocumentTemplate(doc:Y.Doc,sourceId:string,title:string){
  const treatment=treatmentsOf(doc).get(sourceId),source=treatment||referencesOf(doc).get(sourceId)
  if(!source||(!treatment&&source.get('kind'))||!title.trim())return ''
  const id=crypto.randomUUID(),row=new Y.Map<unknown>(),templates=documentTemplatesOf(doc)
  doc.transact(()=>{
    row.set('title',new Y.Text(title.trim()));row.set('rank',lastRank(templates)+1024)
    row.set('kind',treatment?'treatment':'document')
    if(treatment){
      const scenes=new Y.Map<TreatmentRow>();row.set('overview',cloneText(source.get('overview')));row.set('scenes',scenes)
      templates.set(id,row);copyScenes(source,scenes)
    }else{row.set('body',cloneText(source.get('body')));templates.set(id,row)}
  },editorOrigin)
  return id
}
export function useDocumentTemplate(doc:Y.Doc,id:string){
  const source=documentTemplatesOf(doc).get(id)
  if(!source)return ''
  if(source.get('kind')==='treatment')return addTreatment(doc,fieldText(source,'title'),id)
  let target=''
  doc.transact(()=>{
    target=addReference(doc,fieldText(source,'title'))
    referencesOf(doc).get(target)!.set('body',cloneText(source.get('body')))
  },editorOrigin)
  return target
}
export function addTreatmentScene(doc: Y.Doc, document: TreatmentRow, title = '', synopsis = '') {
  const rows = treatmentScenes(document), id = crypto.randomUUID()
  doc.transact(() => rows.set(id, makeScene(title, synopsis, lastRank(rows) + 1024)), editorOrigin)
  return id
}
// Keep each scene's shared text alive. Moving different scenes edits independent ranks.
export function moveTreatmentRow(doc: Y.Doc, rows: Rows, id: string, to: number) {
  const ordered = orderedTreatmentRows(rows), from = ordered.findIndex(([key]) => key === id)
  if (from < 0 || from === to || !Number.isInteger(to) || to < 0 || to >= ordered.length) return false
  const [moved] = ordered.splice(from, 1)
  const before = ordered[to - 1], after = ordered[to]
  const low = before ? Number(before[1].get('rank')) : Number(after[1].get('rank')) - 2048
  const high = after ? Number(after[1].get('rank')) : low + 2048
  const rank = low + (high - low) / 2
  doc.transact(() => {
    if (rank > low && rank < high) moved[1].set('rank', rank)
    else {
      ordered.splice(to, 0, moved)
      ordered.forEach(([, row], i) => row.set('rank', (i + 1) * 1024))
    }
  }, editorOrigin)
  return true
}

export function replaceSharedText(text: Y.Text, next: string) {
  const prev = text.toString()
  let start = 0, end = 0
  while (start < prev.length && start < next.length && prev[start] === next[start]) start++
  while (end < prev.length - start && end < next.length - start && prev[prev.length - 1 - end] === next[next.length - 1 - end]) end++
  const removed = prev.length - start - end, added = next.slice(start, next.length - end)
  text.doc?.transact(() => { if (removed) text.delete(start, removed); if (added) text.insert(start, added) }, editorOrigin)
}

export function writeField(row: TreatmentRow, name: string, value: string) {
  row.doc?.transact(() => {
    const field = row.get(name)
    if (field instanceof Y.Text) replaceSharedText(field, value)
    else row.set(name, new Y.Text(value))
  }, editorOrigin)
}
