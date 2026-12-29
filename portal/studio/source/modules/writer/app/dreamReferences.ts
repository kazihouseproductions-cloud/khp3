import * as Y from 'yjs'
import {choiceName} from './choiceNames'
import {stampUpload,writableDiscussion} from './threadActors'
import {artworkBindings,unlinkArtwork} from './artworkBindings'
import {breakdownCategory} from './catalog'
import {editorOrigin} from './model'
import {referenceThumbnail} from './referenceImage'
import {replaceSharedText} from './treatments'
import {imageOrigin,type ImageRef} from './visualAssets'

export type BoardPoint={x:number;y:number}
export type DepartmentBoardMode='mood'|'dream'
export type DreamReference=ImageRef&{category:string;scene:string}
const supportedSource=(src:unknown):src is string=>typeof src==='string'&&(src==='/signal-still.webp'||/^\/media\/[a-f0-9-]{36}$/i.test(src)||/^data:image\/(?:png|jpeg|webp);base64,/i.test(src))
const references=(doc:Y.Doc)=>doc.getMap<Y.Map<unknown>>('dreamReferences')
const positions=(doc:Y.Doc)=>doc.getMap<BoardPoint>('departmentBoardPositions')
const posKey=(mode:DepartmentBoardMode,category:string,scene:string,id:string)=>JSON.stringify([mode,breakdownCategory(category),scene,id])

export function boardCardWidth(doc:Y.Doc,mode:DepartmentBoardMode,category:string,scene:string,id:string){
  const value=doc.getMap<number>('departmentBoardWidths').get(posKey(mode,category,scene,id))
  return typeof value==='number'&&Number.isFinite(value)?Math.max(96,Math.min(1400,value)):undefined
}
export function setBoardCardWidth(doc:Y.Doc,mode:DepartmentBoardMode,category:string,scene:string,id:string,width:number){
  if(!Number.isFinite(width)||mode==='dream'&&!references(doc).has(id))return
  const widths=doc.getMap<number>('departmentBoardWidths'),key=posKey(mode,category,scene,id)
  const value=Math.round(Math.max(96,Math.min(1400,width)))
  if(widths.get(key)!==value)doc.transact(()=>widths.set(key,value),imageOrigin)
}
export function boardPosition(doc:Y.Doc,mode:DepartmentBoardMode,category:string,scene:string,id:string){
  return positions(doc).get(posKey(mode,category,scene,id))
}
export function placeOnBoard(doc:Y.Doc,mode:DepartmentBoardMode,category:string,scene:string,id:string,point:BoardPoint){
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||mode==='dream'&&!references(doc).has(id))return
  const next={x:Math.max(0,Math.round(point.x)),y:Math.max(0,Math.round(point.y))}
  const key=posKey(mode,category,scene,id),prev=positions(doc).get(key)
  if(prev?.x===next.x&&prev?.y===next.y)return
  doc.transact(()=>positions(doc).set(key,next),imageOrigin)
}

// Undefined matches every scope. An empty string is an explicit project-wide or general reference.
export function dreamReferencesFor(doc:Y.Doc,category?:string,scene?:string):DreamReference[]{
  const result:DreamReference[]=[],department=category===undefined?undefined:breakdownCategory(category)
  for(const [id,row] of references(doc)){
    const cat=String(row.get('category')||''),at=String(row.get('scene')||'')
    if(department!==undefined&&cat!==department||scene!==undefined&&at!==scene)continue
    const src=row.get('src'),text=row.get('name')
    if(!supportedSource(src))continue
    const title=text instanceof Y.Text?text.toString():String(text||'')
    result.push({id,owner:'@dream',category:cat,scene:at,src,title,name:title.trim()||'Untitled reference',stage:choiceName(doc,'Stage',String(row.get('stage')||'')),
      assignedTo:String(row.get('assignedTo')||''),dueDate:String(row.get('dueDate')||''),added:Number(row.get('added'))||0,revisedAt:Number(row.get('revisedAt'))||undefined})
  }
  return result.sort((a,b)=>a.added-b.added||a.id.localeCompare(b.id))
}
export function addDreamReference(doc:Y.Doc,category:string,scene:string,src:string,name:string){
  if(!writableDiscussion(doc))throw Error('Editing is unavailable.')
  if(!supportedSource(src))throw new Error('Unsupported reference image')
  const id=crypto.randomUUID(),row=new Y.Map<unknown>()
  doc.transact(()=>{
    row.set('category',breakdownCategory(category));row.set('scene',scene);row.set('src',src)
    const added=Date.now()
    row.set('name',new Y.Text(name.slice(0,160)));row.set('caption',new Y.Text());row.set('added',added)
    stampUpload(doc,row,id,name,added,undefined,scene)
    references(doc).set(id,row)
  },imageOrigin)
  return id
}
export async function attachDreamReferences(doc:Y.Doc,category:string,scene:string,files:File[],onStored?:(id:string)=>void,canWrite:()=>boolean=()=>true){
  const ids:string[]=[],failed:string[]=[]
  for(const file of files){
    try{
      const src=await referenceThumbnail(file)
      if(!canWrite())break
      doc.transact(()=>{
        const id=addDreamReference(doc,category,scene,src,file.name.replace(/\.[^.]+$/,'')||'Reference')
        ids.push(id);onStored?.(id)
      },imageOrigin)
    }catch{failed.push(file.name)}
  }
  return {count:ids.length,ids,failed}
}
export function dreamReferenceText(doc:Y.Doc,id:string,key:'name'|'caption'){
  return references(doc).get(id)?.get(key)?.toString()||''
}
export function writeDreamCaption(doc:Y.Doc,id:string,value:string){
  const row=references(doc).get(id)
  if(!row||dreamReferenceText(doc,id,'caption')===value)return
  doc.transact(()=>{
    let text=row.get('caption')
    if(!(text instanceof Y.Text)){text=new Y.Text();row.set('caption',text)}
    replaceSharedText(text as Y.Text,value)
  },editorOrigin)
}
export function renameDreamReference(doc:Y.Doc,id:string,value:string){
  const field=references(doc).get(id)?.get('name')
  if(field instanceof Y.Text&&field.toString()!==value)doc.transact(()=>replaceSharedText(field,value.slice(0,160)),editorOrigin)
}
export function removeDreamReference(doc:Y.Doc,id:string){
  if(!references(doc).has(id))return
  doc.transact(()=>{
    for(const [key,binding] of [...artworkBindings(doc)])if(binding.imageId===id)unlinkArtwork(doc,key)
    const primary=doc.getMap<string>('referencePrimary')
    for(const [key,value] of primary)if(value===id)primary.delete(key)
    references(doc).delete(id)
    doc.getMap('artTextStyles').delete(id)
    doc.getMap('photoFrames').delete(id)
    const reactions=doc.getMap<string>('artReactions')
    for(const [key,image] of reactions)if(image===id){reactions.delete(key);doc.getMap('artReactionKinds').delete(key)}
    for(const layout of [positions(doc), doc.getMap<number>('departmentBoardWidths')]){
      for(const key of [...layout.keys()]){
        try{const parts=JSON.parse(key);if(parts[0]==='dream'&&parts[3]===id)layout.delete(key)}catch{}
      }
    }
  },imageOrigin)
}
