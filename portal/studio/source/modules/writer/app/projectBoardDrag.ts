import type * as Y from 'yjs'

export const documentClipDragType='application/x-cutroom-document-clip'
export const boardDragType='application/x-cutroom-project-item'
export type BoardLink={key:string;imageId?:string;department?:string;sceneId?:string;stageFilter?:string;ids?:string[]}
export function writeBoardDrag(data:DataTransfer,link:BoardLink,doc:Y.Doc){
  data.effectAllowed=link.key==='@placements'?'move':link.key==='@department'?'copyMove':'copy'
  if(link.key==='@document'&&link.imageId)data.setData(documentClipDragType,link.imageId)
  data.setData(boardDragType,JSON.stringify({...link,project:doc.guid}))
}
export function readBoardDrag(data:DataTransfer,doc:Y.Doc):BoardLink|null{
  try{
    const link=JSON.parse(data.getData(boardDragType))
    if(link.project!==doc.guid||typeof link.key!=='string')return null
    if(link.key==='@department')return typeof link.department==='string'&&link.department.trim()&&(!link.sceneId||typeof link.sceneId==='string')?{key:link.key,department:link.department,...(link.sceneId?{sceneId:link.sceneId}:{}),...(typeof link.stageFilter==='string'&&link.stageFilter?{stageFilter:link.stageFilter}:{})}:null
    if(link.key==='@placements'||link.key==='@shortcut')return Array.isArray(link.ids)&&link.ids.length&&link.ids.every((id:unknown)=>typeof id==='string')?{key:link.key,ids:link.ids}:null
    if(link.imageId!==undefined&&typeof link.imageId!=='string')return null
    return {key:link.key,...(link.imageId?{imageId:link.imageId}:{}),...(typeof link.sceneId==='string'&&link.sceneId?{sceneId:link.sceneId}:{})}
  }catch{return null}
}
