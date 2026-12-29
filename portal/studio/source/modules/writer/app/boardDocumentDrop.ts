import type * as Y from 'yjs'
import {addReferenceLinks,referenceAddress} from './documentLinks'
import {referencesOf,fieldText} from './treatments'
import {importPDFReference,isReferencePDF} from './documentPDF'
import {documentBoardKey,materializeClip,type ClipSelection} from './documentReferenceClips'
import {writableDiscussion} from './threadActors'
import type {BoardLink} from './projectBoardDrag'

export function boardDocumentDrop(data:DataTransfer){
  const files=Array.from(data.files||[]).filter(isReferencePDF)
  const raw=data.getData('text/uri-list')||(!files.length?data.getData('text/plain'):'')
  const lines=raw.trim().split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('#'))
  const addresses=lines.length&&lines.every(line=>/^https?:\/\//i.test(line)&&!/[\u0000-\u0020]/.test(line)&&referenceAddress(line))?[...new Set(lines.map(line=>referenceAddress(line)!.address))]:[]
  return {files,addresses}
}
export async function importBoardDocuments(doc:Y.Doc,inputs:ReturnType<typeof boardDocumentDrop>,canWrite:()=>boolean,accept:(link:BoardLink)=>void){
  const writable=()=>canWrite()&&writableDiscussion(doc)
  const failed:string[]=[]
  function place(selection:ClipSelection){if(writable()){const id=materializeClip(doc,selection);if(id)accept({key:documentBoardKey,imageId:id})}}
  for(const file of inputs.files){
    if(!writable())break
    try{const sourceId=await importPDFReference(doc,file,writable);place({sourceId,page:1})}catch{if(writable())failed.push(file.name)}
  }
  for(const url of inputs.addresses){
    if(!writable())break
    try{
      const prior=[...referencesOf(doc)].find(([,row])=>fieldText(row,'url')===url)?.[0]
      place({sourceId:prior||addReferenceLinks(doc,url,'')[0]})
    }catch{failed.push(url)}
  }
  return failed
}
