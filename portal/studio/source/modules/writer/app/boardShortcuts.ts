import * as Y from 'yjs'
import {boardSource,deleteBoardPlacements,folderTitle,listRows,placeCard,placements,projectPlacements,sceneFolderTitles,type BoardPlacement} from './projectBoard'
import {departmentName} from './departments'
import {sceneArt,sceneCover} from './sceneCover'
import {screenplayLayout} from './sceneLayout'
import {sceneSynopsis} from './sceneSynopsis'
import {artworkById,assetCover,imagesFor,imageDescription,imageOrigin,visualInventory} from './visualAssets'
import {itemDescription} from './itemDescription'
import type {BoardLink} from './projectBoardDrag'

export type PreviewMember={id:string;title:string;description?:string;image?:string;link?:BoardLink;folderId?:string;placementId?:string}
export type FrozenEntry={id?:string;title:string;description?:string;image?:string}
export type FrozenCard=FrozenEntry&{entries?:FrozenEntry[]}
export function frozenCard(doc:Y.Doc,id:string):FrozenCard|undefined{
  const row=projectPlacements(doc).get(id),data=row?.get('frozen') as FrozenCard|undefined
  if(!row||!data)return undefined
  const result={...data,title:String(row.get('text')||data.title),description:String(row.get('description')??data.description??'')}
  if(data.entries){
    const entries=data.entries.map((entry,i)=>({...entry,id:String(i)}))
    for(const [field,title] of row)if(field.startsWith('snapshotAdd:'))entries.push({id:field.slice(12),title:String(title)})
    result.entries=entries.filter(entry=>!row.get('snapshotRemove:'+entry.id)).map(entry=>({...entry,title:String(row.get('snapshotName:'+entry.id)??entry.title)}))
  }
  return result
}
export function editFrozenEntry(doc:Y.Doc,card:string,id:string|undefined,title:string){
  const row=projectPlacements(doc).get(card)
  if(!row||row.get('kind')!=='snapshot')return
  const name=title.trim()
  doc.transact(()=>{
    if(id===undefined){if(name)row.set('snapshotAdd:'+crypto.randomUUID(),name)}
    else if(name)row.set('snapshotName:'+id,name)
    else row.set('snapshotRemove:'+id,true)
  },imageOrigin)
}

function linkPreview(doc:Y.Doc,link:BoardLink,title:string):PreviewMember{
  const asset=visualInventory(doc).items.get(link.key),scene=asset?.category==='Scene'?screenplayLayout(doc).scenes.find(s=>s.id===asset.id):undefined
  const image=link.imageId?artworkById(doc).get(link.imageId):scene?sceneCover(doc,scene.id):assetCover(doc,link.key)
  return {id:link.imageId||link.key,title:link.imageId?(image?.title||image?.name||title):scene?((scene.number?scene.number+'. ':'')+scene.heading):asset?.name||title,
    description:link.imageId?imageDescription(doc,link.imageId):scene?sceneSynopsis(doc,scene).text:itemDescription(doc,link.key),image:image?.src,link}
}
export function placementPreview(doc:Y.Doc,placement:BoardPlacement,all:BoardPlacement[],titles=sceneFolderTitles(doc)):PreviewMember{
  const c=boardSource(all,placement)
  if(!c)return {id:placement.id,title:'Source unavailable'}
  if(c.kind==='snapshot')return {id:c.id,...frozenCard(doc,c.id),title:c.text||frozenCard(doc,c.id)?.title||'Snapshot',placementId:c.id}
  if(c.key)return {...linkPreview(doc,{key:c.key,imageId:c.imageId||undefined,sceneId:c.scopeScene},c.fallback),id:placement.id,placementId:c.id}
  const title=c.kind==='folder'?folderTitle(c,titles,doc):c.text||(c.department?departmentName(doc,c.department):c.kind==='list'?'List':c.kind==='slot'?'Image slot':'Note')
  return {id:placement.id,title,description:String(projectPlacements(doc).get(c.id)?.get('description')||''),...(c.kind==='folder'?{folderId:c.id}:{}),placementId:c.id}
}
export function previewMembers(doc:Y.Doc,placement:BoardPlacement,all=placements(doc)):PreviewMember[]{
  const c=boardSource(all,placement);if(!c)return []
  const children=all.filter(p=>p.folder===c.id).sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id))
  if(c.kind==='list')return listRows(doc,c,children).map(row=>row.link?{...linkPreview(doc,row.link,row.name),id:row.id}:{id:row.id,title:row.name})
  if(c.kind==='folder'){const titles=sceneFolderTitles(doc);return children.map(p=>placementPreview(doc,p,all,titles))}
  if(c.kind==='asset'){
    const inventory=visualInventory(doc),asset=inventory.items.get(c.key)
    if(!asset)return []
    const scene=asset.category==='Scene'?asset.id:c.scopeScene
    const members=asset.category==='Scene'?(inventory.byScene.get(asset.id)||[]).filter(a=>a.category!=='Scene').map(a=>linkPreview(doc,{key:a.key,sceneId:scene},a.name)):[]
    const images=asset.category==='Scene'?sceneArt(doc,asset.id):imagesFor(doc,asset.key)
    for(const image of images)members.push(linkPreview(doc,{key:image.sourceOwner||image.owner,imageId:image.id,sceneId:scene},image.title||image.name))
    return members
  }
  return []
}
const staticMember=({title,description,image}:PreviewMember)=>({title,...(description?{description}:{}),...(image?{image}:{})})
// Freeze the visible values, including artwork, and discard all external IDs.
// Source material continues to belong to the item, scene, folder or list.
export function detachBoardCard(doc:Y.Doc,id:string){
  const all=placements(doc),placement=all.find(c=>c.id===id),source=placement&&boardSource(all,placement)
  if(!placement||!source||!['asset','reference','folder','list'].includes(source.kind))return ''
  const frozen:FrozenCard=staticMember(placementPreview(doc,placement,all))
  if(['list','folder'].includes(source.kind))frozen.entries=previewMembers(doc,placement,all).map(staticMember)
  let nextId=''
  doc.transact(()=>{
    nextId=placeCard(doc,placement,undefined,frozen.title,placement.width,placement.folder)
    const row=projectPlacements(doc).get(nextId)!
    row.set('kind','snapshot');row.set('frozen',frozen)
    if(frozen.description)row.set('description',frozen.description)
    if(placement.frame)row.set('frame',placement.frame)
    if(placement.kind==='folder'||placement.kind==='list'){
      // A canonical board is also the source for its manually recorded members.
      // Keep it reachable when this is the only placement of the board.
      if(!source.department&&!source.listSource&&!all.some(c=>c.shortcutOf===id)){row.set('x',placement.x+placement.width+24);return}
    }
    deleteBoardPlacements(doc,[id])
  },imageOrigin)
  return nextId
}
