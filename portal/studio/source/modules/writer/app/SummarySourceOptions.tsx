import type * as Y from 'yjs'
import {summaryDocuments} from './summaryDocuments'
import {projectSummarySource,type ProjectSummarySource} from './sceneSynopsis'

export const projectChoice='@project'
export const beatChoice='@beat-sheet'
export function sourceValue(source:ProjectSummarySource){
  return source.kind==='document'?source.documentId:source.kind==='beat-notes'?'@beat-notes':source.kind==='beat-sheet'?beatChoice:''
}
export function sourceFromValue(value:string):ProjectSummarySource {
  return value==='@beat-notes'?{kind:'beat-notes'}:value===beatChoice?{kind:'beat-sheet'}:value?{kind:'document',documentId:value}:{kind:'script'}
}

export function SummarySourceOptions({doc,selected,projectOption=false}:{doc:Y.Doc;selected:string;projectOption?:boolean}){
  const documents=summaryDocuments(doc),current=projectSummarySource(doc)
  const projectName=current.kind==='beat-notes'?'Beat notes':current.kind==='beat-sheet'?'Beat sheet':current.kind==='script'?'Script':documents.find(d=>d.id===current.documentId)?.title||'BG document'
  return <>
    {projectOption&&<option value={projectChoice}>Project default · {projectName}</option>}
    <option value="">Script</option><option value={beatChoice}>Beat sheet</option>
    <option value="@beat-notes">Beat notes</option>{documents.map(d=><option key={d.id} value={d.id}>{d.treatment?'Treatment · ':''}{d.title}</option>)}
      {!documents.length&&<option disabled value="@no-document">Treatment (add in Documents)</option>}
      {selected&&![projectChoice,beatChoice,'@beat-notes'].includes(selected)&&!documents.some(d=>d.id===selected)&&<option value={selected}>Removed BG document</option>}

  </>
}
