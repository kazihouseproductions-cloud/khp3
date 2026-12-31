import {contentWriter} from './threadActors'
import {postBoardThread} from './threadBoardData'
import * as Y from 'yjs'
import {replaceSharedText} from './treatments'
import {boardListCategory,boardListId,isBoardListCategory,keepListCategoryName,legacyListItem} from './boardListCatalog'
import {addSheetItem,matchesStageFilter} from './sheetData'
import {assignNewSceneAppearance} from './sheetAppearance'
import {artworkById,imageOrigin,assetCover,assetKey,imagesFor,sceneKey,visualInventory,type VisualAsset} from './visualAssets'
import {dreamReferencesFor,type DepartmentBoardMode} from './dreamReferences'
import {artworkBindings} from './artworkBindings'
import {categoriesFor,normalizedName} from './catalog'
import {activeDepartments,departmentName} from './departments'
import {displayAssetName,presentationName} from './assetNames'
import {photoFrame,presentedSize,type PhotoSource} from './photoFrame'
import {boardSlots,boardPictureHeight,compactGrid,type BoardArrangement} from './boardArrangement'
import {departmentBoardVisibility} from './departmentBoardVisibility'
import {itemDescription} from './itemDescription'
import {sceneArt} from './sceneCover'
import {screenplayLayout} from './sceneLayout'
import type {BoardLink} from './projectBoardDrag'
import {clipsOf,documentBoardKey} from './documentReferenceClips'

export type Point={x:number;y:number}
export type BoardPlacement=Point&{id:string;kind:'generator'|'note'|'asset'|'reference'|'folder'|'list'|'slot'|'frame'|'shortcut'|'snapshot';shortcutOf?:string;frame?:string;presentation?:'sticker';listContents?:'both'|'images';listSource?:'production';listStageFilter?:string;entryDepartment?:string;key:string;imageId:string;width:number;height?:number;text:string;folder:string;sourceScene:string;scopeScene?:string;department:string;fallback:string;seed:string}
export const isOverviewRoot=(id:string)=>id.startsWith('board-overview:')
export const boardImageOwner=assetKey('Scene','@project-mood-board')
export const projectPlacements=(doc:Y.Doc)=>doc.getMap<Y.Map<unknown>>('projectMoodPlacements')
const coord=(value:number)=>Math.round(Math.max(0,Number.isFinite(value)?value:0))
const limitHeight=(value:number)=>Math.max(82,Math.min(1400,Math.round(value)||120))
const cardWidth=(value:number)=>Math.max(112,Math.min(1200,Math.round(value)||212))
export function placements(doc:Y.Doc):BoardPlacement[]{
  const rows:BoardPlacement[]=[...projectPlacements(doc)].map(([id,row])=>({
    id,kind:(row.get('kind')||'note') as BoardPlacement['kind'],key:String(row.get('key')||''),imageId:String(row.get('imageId')||''),
    x:coord(Number(row.get('x'))),y:coord(Number(row.get('y'))),width:cardWidth(Number(row.get('width'))),...(row.has('height')?{height:limitHeight(Number(row.get('height')))}:{}),text:String(row.get('text')||''),
    ...(row.get('listContents')==='both'||row.get('listContents')==='images'?{listContents:row.get('listContents') as 'both'|'images'}:{}),
    ...(row.get('presentation')==='sticker'?{presentation:'sticker' as const}:{}),
    ...(row.get('listSource')==='production'?{listSource:'production' as const}:{}),
    ...(row.has('listStageFilter')?{listStageFilter:String(row.get('listStageFilter'))}:{}),
    ...(row.has('entryDepartment')?{entryDepartment:String(row.get('entryDepartment'))}:{}),
    ...(row.has('shortcutOf')?{shortcutOf:String(row.get('shortcutOf'))}:{}),
    ...(row.has('frame')?{frame:String(row.get('frame'))}:{}),folder:String(row.get('folder')||''),sourceScene:String(row.get('sourceScene')||''),department:String(row.get('department')||''),...(row.has('scopeScene')?{scopeScene:String(row.get('scopeScene'))}:{}),fallback:String(row.get('fallback')||''),seed:String(row.get('seed')||'')
  }))
  // Old list notes and untouched cards propagated from them resolve to the
  // same asset without writing a migration when a viewer opens the board.
  const store=projectPlacements(doc)
  for(const card of rows){
    if(card.kind!=='note')continue
    const raw=store.get(card.id)!
    let member=legacyListItem(doc,card.id,raw)
    const origin=raw.get('listOrigin')
    if(!member&&typeof origin==='string'){
      try{
        const [parent,id]=JSON.parse(origin),entry=store.get(id)
        if(entry&&entry.get('folder')===parent&&String(entry.get('text')||'')===card.text)member=legacyListItem(doc,id,entry)
      }catch{/* Unknown origins remain independent notes. */}
    }
    if(member){card.kind='asset';card.key=member.key;card.fallback=member.name}
  }
  const folders=new Map(rows.filter(c=>c.kind==='folder').map(c=>[c.id,c]))
  const lists=new Set(rows.filter(c=>c.kind==='list').map(c=>c.id))
  for(const row of rows)if(row.folder&&!row.folder.startsWith('desk/')&&!folders.has(row.folder)&&!(lists.has(row.folder)&&['note','asset','reference'].includes(row.kind)))row.folder=''
  // Concurrent moves can independently pass each editor's ancestor check. Keep
  // the resulting folders reachable by exposing the same cycle leader at root.
  const visited=new Set<string>()
  for(const f of folders.values()){
    const chain:string[]=[],seen=new Set<string>();let cursor:BoardPlacement|undefined=f
    while(cursor&&!visited.has(cursor.id)){
      if(seen.has(cursor.id)){const cycle=chain.slice(chain.indexOf(cursor.id)).sort();folders.get(cycle[0])!.folder='';break}
      seen.add(cursor.id);chain.push(cursor.id);cursor=folders.get(cursor.folder)
    }
    for(const id of chain)visited.add(id)
  }
  return rows
}
export function folderChain(cards:BoardPlacement[],id:string){
  const all=new Map(cards.filter(c=>c.kind==='folder').map(c=>[c.id,c]))
  const route:BoardPlacement[]=[],seen=new Set<string>()
  let next=all.get(id)
  while(next&&!seen.has(next.id)){route.unshift(next);seen.add(next.id);next=all.get(next.folder)}
  return route
}
export function sceneFolderTitles(doc:Y.Doc){
  return new Map(screenplayLayout(doc).scenes.map((s,i)=>[s.id,'Scene '+(s.number||String(i+1))+' · '+(s.heading||'Untitled scene')]))
}
export const folderTitle=(c:BoardPlacement,titles:Map<string,string>,doc?:Y.Doc)=>c.text.trim()||titles.get(c.sourceScene)||(c.department&&doc?departmentName(doc,c.department)+(c.scopeScene?' · '+(titles.get(c.scopeScene)?.split(' · ')[0]||'Scene'):''):'')||c.fallback||c.department||'Untitled folder'
function insert(doc:Y.Doc,id:string,point:Point,kind:BoardPlacement['kind'],folder:string,text:string,width:number,extras:Record<string,string>={}){
  const row=new Y.Map<unknown>()
  row.set('kind',kind);row.set('folder',folder);row.set('x',coord(point.x));row.set('y',coord(point.y));row.set('width',cardWidth(width));row.set('text',new Y.Text(text))
  for(const [key,value] of Object.entries(extras))if(value)row.set(key,value)
  projectPlacements(doc).set(id,row)
  return id
}
export function placeGenerator(doc:Y.Doc,point:Point,folder:string){
  return insert(doc,crypto.randomUUID(),point,'generator',folder,'',360)
}
export function placeCard(doc:Y.Doc,point:Point,link?:BoardLink,text='',width=212,folder=''){
  const id=crypto.randomUUID()
  doc.transact(()=>insert(doc,id,point,link?.imageId?'reference':link?'asset':'note',folder,text,width,link?{key:link.key,imageId:link.imageId||'',scopeScene:link.sceneId||'',fallback:visualInventory(doc).items.get(link.key)?.name||''}:{}),imageOrigin)
  return id
}
export function createBoardFolder(doc:Y.Doc,title:string,folder:string,point:Point){
  const id=crypto.randomUUID()
  doc.transact(()=>insert(doc,id,point,'folder',folder,title.trim().slice(0,160)||'Untitled folder',212),imageOrigin)
  return id
}
// A shortcut has its own position. All contents and edits belong to the source.
export function boardSource(all:BoardPlacement[],card:BoardPlacement){
  return card.kind==='shortcut'?all.find(c=>c.id===card.shortcutOf&&['folder','list'].includes(c.kind)):card
}
export function entersOwnBoard(all:BoardPlacement[],roots:Set<string>,destination:string){
  if(!destination)return false
  const queue=[...roots],seen=new Set<string>(),edges=new Map<string,string[]>()
  const append=(id:string,target:string)=>{const next=edges.get(id);if(next)next.push(target);else edges.set(id,[target])}
  for(const card of all){
    if(card.shortcutOf)append(card.id,card.shortcutOf)
    if(card.folder&&(card.kind==='folder'||card.kind==='shortcut'))append(card.folder,card.id)
  }
  for(let cursor=0;cursor<queue.length;cursor++){
    const id=queue[cursor]
    if(id===destination)return true
    if(seen.has(id))continue
    seen.add(id)
    for(const child of edges.get(id)||[])queue.push(child)
  }
  return false
}
export function createBoardShortcut(doc:Y.Doc,id:string,destination:string,point?:Point){
  const all=placements(doc),card=all.find(c=>c.id===id),source=card&&boardSource(all,card)
  if(!source||!['folder','list'].includes(source.kind)||destination&&!all.some(c=>c.id===destination&&c.kind==='folder'))return ''
  if(entersOwnBoard(all,new Set([source.id]),destination))return ''
  const shortcut=crypto.randomUUID(),at=point||nextBoardSlot(all.filter(c=>c.folder===destination))
  doc.transact(()=>insert(doc,shortcut,at,'shortcut',destination,'',card!.width,{shortcutOf:source.id}),imageOrigin)
  return shortcut
}
export function boardLinkExists(doc:Y.Doc,link:BoardLink){
  if(link.key==='@shortcut')return !!link.ids?.some(id=>['folder','list','shortcut'].includes(String(projectPlacements(doc).get(id)?.get('kind'))))
  if(link.key==='@department')return !!link.department&&categoriesFor(doc).includes(link.department)
  if(link.key==='@placements')return !!link.ids?.some(id=>projectPlacements(doc).has(id))
  if(link.key===documentBoardKey)return !!link.imageId&&clipsOf(doc).has(link.imageId)
  if(link.key==='@dream')return !!link.imageId&&dreamReferencesFor(doc).some(ref=>ref.id===link.imageId)
  if(link.imageId)return imagesFor(doc,link.key).some(ref=>ref.id===link.imageId)
  return visualInventory(doc).items.has(link.key)
}
export function updatePositions(doc:Y.Doc,points:Map<string,Point>,width?:number,height?:number){
  doc.transact(()=>{for(const [id,p] of points){
    const row=projectPlacements(doc).get(id);if(!row)continue
    if(width!==undefined){
      const w=cardWidth(width),h=height!==undefined?limitHeight(height):undefined
      if(row.get('width')===w&&(h===undefined||row.get('height')===h))continue
      row.set('width',w);if(h!==undefined)row.set('height',h)
    }else{
      const x=coord(p.x),y=coord(p.y);if(row.get('x')===x&&row.get('y')===y)continue
      row.set('x',x);row.set('y',y)
    }
    if(row.has('seed'))row.set('arranged',true)
  }},imageOrigin)
}
export function updateBoardText(doc:Y.Doc,id:string,text:string){
  const field=projectPlacements(doc).get(id)?.get('text')
  if(field instanceof Y.Text)doc.transact(()=>{
    replaceSharedText(field,text)
    if(projectPlacements(doc).get(id)?.get('kind')==='list')keepListCategoryName(doc,id)
  },imageOrigin)
}
function preserveBoardListMembers(doc:Y.Doc,all:BoardPlacement[],affected:Set<string>){
  const store=projectPlacements(doc),planned=doc.getMap<string>('sheetItems')
  for(const card of all){
    if(card.kind!=='asset')continue
    const raw=store.get(card.id)
    if(raw?.get('kind')!=='note')continue
    const [category,memberId]=JSON.parse(card.key) as [string,string]
    if(!isBoardListCategory(category))continue
    const listId=boardListId(category)
    if(!affected.has(card.id)&&!affected.has(listId)&&!affected.has(memberId))continue
    if(!planned.has(card.key))planned.set(card.key,card.fallback)
    keepListCategoryName(doc,listId)
    raw.set('kind','asset');raw.set('key',card.key);raw.set('fallback',card.fallback)
  }
}
export function removePlacements(doc:Y.Doc,ids:Iterable<string>){
  const removing=new Set(ids),all=placements(doc),store=projectPlacements(doc)
  doc.transact(()=>{
    preserveBoardListMembers(doc,all,removing)
    for(const c of all){
      if(removing.has(c.id)||!removing.has(c.folder))continue
      const surviving=folderChain(all,c.folder).filter(f=>!removing.has(f.id)).at(-1)?.id||''
      store.get(c.id)?.set('folder',surviving)
    }
    for(const id of removing)store.delete(id)
  },imageOrigin)
}
export function movePlacements(doc:Y.Doc,ids:Iterable<string>,folder:string,point?:Point){
  const all=placements(doc),to=all.find(c=>c.id===folder&&c.kind==='folder')
  if(folder&&!to)return []
  const selected=withFrameMembers(all,ids),blocked=folderChain(all,folder).some(c=>selected.has(c.id))
  if(blocked||entersOwnBoard(all,selected,folder))return []
  const roots=all.filter(c=>selected.has(c.id)&&!folderChain(all,c.folder).some(p=>selected.has(p.id)))
  if(!roots.length)return []
  const x=Math.min(...roots.map(c=>c.x)),y=Math.min(...roots.map(c=>c.y))
  const items=all.filter(c=>c.folder===folder&&!selected.has(c.id))
  const at=point||nextBoardSlot(items)
  doc.transact(()=>{preserveBoardListMembers(doc,all,selected);for(const c of roots){
    const row=projectPlacements(doc).get(c.id)!
    if(c.folder!==folder){row.set('folder',folder);if(c.frame&&!selected.has(c.frame))row.delete('frame')}
    if(row.has('seed'))row.set('arranged',true)
    row.set('x',coord(at.x+c.x-x));row.set('y',coord(at.y+c.y-y))
  }},imageOrigin)
  return roots.map(c=>c.id)
}
export function duplicatePlacements(doc:Y.Doc,cards:BoardPlacement[],next?:Point,folder=cards[0]?.folder||''){
  if(!cards.length)return []
  const all=placements(doc),titles=sceneFolderTitles(doc)
  const withMembers=withFrameMembers(all,cards.map(c=>c.id))
  const copies=new Map<string,string>()
  const parentById=new Map(all.map(c=>[c.id,c.folder]))
  cards=all.filter(c=>{
    if(!withMembers.has(c.id))return false
    for(let parent=c.folder;parent;parent=parentById.get(parent)||'')if(withMembers.has(parent))return false
    return true
  })
  const ids:string[]=[],left=Math.min(...cards.map(c=>c.x)),top=Math.min(...cards.map(c=>c.y))
  function copy(c:BoardPlacement,dest:string,point:Point){
    const id=crypto.randomUUID()
    insert(doc,id,point,c.kind,dest,c.kind==='folder'?folderTitle(c,titles,doc):c.text,c.width,{key:c.key,imageId:c.imageId,fallback:c.fallback,scopeScene:c.kind==='folder'?'':c.scopeScene||'',department:c.kind==='list'?c.department:'',presentation:c.presentation||'',listContents:c.listContents||'',listSource:c.listSource||'',listStageFilter:c.listStageFilter||'',entryDepartment:c.entryDepartment||'',shortcutOf:c.shortcutOf||''})
    for(const field of [...projectPlacements(doc).get(c.id)!.keys()].filter(k=>k==='mergedComments'||k==='frozen'||k.startsWith('snapshot')||k==='description'||k==='slotLabelled'||k==='color'||k==='symbol'||k==='listRepeat'||k==='listArrangement'||k==='listOutput'||k.startsWith('listOmit:'))){
      const value=projectPlacements(doc).get(c.id)?.get(field);if(value)projectPlacements(doc).get(id)!.set(field,value)
    }
    copies.set(c.id,id)
    if(c.height!==undefined)projectPlacements(doc).get(id)?.set('height',c.height)
    if(c.kind==='folder'||c.kind==='list')for(const child of all.filter(child=>child.folder===c.id))copy(child,id,child)
    return id
  }
  doc.transact(()=>{
    for(const c of cards)ids.push(copy(c,folder,{x:(next?.x??left+24)+c.x-left,y:(next?.y??top+24)+c.y-top}))
    for(const c of all)if(c.frame&&copies.has(c.id)&&copies.has(c.frame))projectPlacements(doc).get(copies.get(c.id)!)?.set('frame',copies.get(c.frame))
  },imageOrigin)
  return ids
}
function pictureHeight(doc:Y.Doc,image:PhotoSource,width:number){
  const frame=photoFrame(doc,image)
  if(!frame)return boardPictureHeight(image.src,width)
  const size=presentedSize(frame)
  return Math.min(590,Math.ceil(width*size.height/size.width))
}
type BoardSpace=Pick<BoardPlacement,'x'|'y'|'width'|'height'>
export const nextBoardSlot=(items:BoardSpace[])=>boardSlots(items)()
function placementSpace(doc:Y.Doc,c:BoardPlacement):BoardSpace{
  if(c.height)return c
  let height=182
  if(c.presentation==='sticker')height=72+18*Math.ceil(itemDescription(doc,c.key).length/Math.max(16,Math.floor(c.width/7.5)))
  else if(c.kind==='asset'||c.kind==='reference'){
    const image=c.key==='@dream'?dreamReferencesFor(doc).find(i=>i.id===c.imageId):c.kind==='reference'?imagesFor(doc,c.key).find(i=>i.id===c.imageId):imagesFor(doc,c.key)[0]
    height=(c.kind==='asset'?66:49)+(image?pictureHeight(doc,image,c.width):0)
    if(c.kind==='asset')height+=22*Math.ceil(itemDescription(doc,c.key).length/Math.max(16,Math.floor(c.width/7.5)))
  }else if(c.kind==='list')height=140+26*((c.department?groupMembers(doc,c.department,c.scopeScene).length:0)+[...projectPlacements(doc).values()].filter(r=>r.get('folder')===c.id).length)
  else if(c.kind==='note')height=Math.max(90,44+23*Math.ceil(c.text.length/Math.max(16,Math.floor(c.width/7.5))))
  return {...c,height}
}

export function arrangeBoardCards(doc:Y.Doc,cards:BoardPlacement[],arrangement:BoardArrangement,heights?:Map<string,number>){
  if(!cards.length)return
  const sorted=[...cards].sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id))
  const selected=new Set(cards.map(c=>c.id)),others=placements(doc).filter(c=>c.folder===cards[0].folder&&!selected.has(c.id))
  const size=(c:BoardPlacement)=>heights?.get(c.id)?{...c,height:heights.get(c.id)}:placementSpace(doc,c)
  const slots=boardSlots(others.map(size),arrangement,{x:Math.min(...cards.map(c=>c.x)),y:Math.min(...cards.map(c=>c.y))})
  updatePositions(doc,new Map(sorted.map(c=>[c.id,slots(c.width,size(c).height)])))
}

function forgetDepartmentCanvas(doc:Y.Doc,card:BoardPlacement){
  const row=projectPlacements(doc).get(card.id)
  if(row?.get('departmentCanvas'))departmentBoardVisibility(doc,row.get('canvasMode')==='dream'?'dream':'mood',String(row.get('canvasDepartment')??card.department),card.scopeScene||'').clear()
}
export function deleteBoardPlacements(doc:Y.Doc,ids:Iterable<string>){
  const all=placements(doc),children=new Map<string,BoardPlacement[]>()
  for(const c of all){const list=children.get(c.folder)||[];list.push(c);children.set(c.folder,list)}
  const roots=new Set(ids),store=projectPlacements(doc),promoted=new Map<string,BoardPlacement>()
  let deleting=new Set<string>()
  // Removing one placement preserves a folder/list wherever else it is linked.
  // Recompute the subtree after each promotion: a rescued folder can contain
  // the last surviving shortcut to another source inside the original subtree.
  for(;;){
    deleting=new Set<string>()
    const queue=[...roots]
    for(let i=0;i<queue.length;i++){
      const id=queue[i];if(deleting.has(id)||promoted.has(id))continue
      deleting.add(id);for(const child of children.get(id)||[])queue.push(child.id)
    }
    const spare=all.find(c=>c.shortcutOf&&deleting.has(c.shortcutOf)&&!deleting.has(c.id)&&!promoted.has(c.shortcutOf))
    if(!spare?.shortcutOf)break
    promoted.set(spare.shortcutOf,spare)
  }
  doc.transact(()=>{
    preserveBoardListMembers(doc,all,deleting)
    for(const [id,replacement] of promoted){
      const source=store.get(id)!
      for(const field of ['x','y','width','folder','height','frame'] as const){
        const value=replacement[field];if(value===undefined)source.delete(field);else source.set(field,value)
      }
      store.delete(replacement.id)
    }
    for(const c of all){
      if(deleting.has(c.id)){forgetDepartmentCanvas(doc,c);store.delete(c.id)}
      else if(c.frame&&deleting.has(c.frame))store.get(c.id)?.delete('frame')
    }
  },imageOrigin)
  return deleting.size+promoted.size
}
export function clearBoard(doc:Y.Doc,folder:string){
  return deleteBoardPlacements(doc,placements(doc).filter(c=>c.folder===folder&&!isOverviewRoot(c.id)).map(c=>c.id))
}
type ReleasedEntry={id:string;home?:{folder:string;x:number;y:number}}
export function toggleReleasedFolder(doc:Y.Doc,placement:BoardPlacement){
  const releases=doc.getMap<ReleasedEntry[]>('releasedBoardContents'),saved=releases.get(placement.id),all=placements(doc)
  let output:string[]=[]
  doc.transact(()=>{
    if(saved){
      for(const entry of saved){
        const live=projectPlacements(doc).get(entry.id)
        if(!live||live.get('folder')!==placement.folder)continue
        if(entry.home)movePlacements(doc,[entry.id],entry.home.folder,entry.home)
        else deleteBoardPlacements(doc,[entry.id])
      }
      releases.delete(placement.id);output=[placement.id]
    }else{
      output=releaseFolder(doc,placement)
      if(output.length)releases.set(placement.id,output.map(id=>{const old=all.find(c=>c.id===id);return old?{id,home:{folder:old.folder,x:old.x,y:old.y}}:{id}}))
    }
  },imageOrigin)
  return output
}
export function releaseFolder(doc:Y.Doc,placement:BoardPlacement){
  const all=placements(doc),source=boardSource(all,placement)
  if(source?.kind!=='folder')return []
  const members=all.filter(c=>c.folder===source.id).sort((a,b)=>a.y-b.y||a.x-b.x)
  const slots=boardSlots(all.filter(c=>c.folder===placement.folder).map(c=>placementSpace(doc,c)),compactGrid,{x:placement.x+Math.max(placement.width,220)+20,y:placement.y})
  const ids:string[]=[]
  doc.transact(()=>{for(const member of members){
    const at=slots(member.width,placementSpace(doc,member).height),target=boardSource(all,member)
    if(!target)continue
    if(source.id===placement.id&&!source.id.startsWith('board-')&&!source.sourceScene&&!source.department){
      ids.push(...movePlacements(doc,[member.id],placement.folder,at))
    }else if(target.kind==='list'||target.kind==='folder'){
      const id=createBoardShortcut(doc,target.id,placement.folder,at);if(id)ids.push(id)
    }else if(target.kind==='asset'||target.kind==='reference'){
      ids.push(placeCard(doc,at,{key:target.key,imageId:target.imageId,sceneId:target.scopeScene},'',target.width,placement.folder))
    }else ids.push(...duplicatePlacements(doc,[member],at,placement.folder))
  }},imageOrigin)
  return ids
}

export function unpackFolder(doc:Y.Doc,id:string,layout:BoardArrangement=compactGrid){
  const all=placements(doc),folder=all.find(c=>c.id===id&&c.kind==='folder');if(!folder)return []
  const children=all.filter(c=>c.folder===id).sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id))
  const slots=boardSlots(all.filter(c=>c.folder===folder.folder&&c.id!==id).map(c=>placementSpace(doc,c)),layout,folder)
  doc.transact(()=>{
    const store=projectPlacements(doc)
    for(const c of children){
      const point=slots(c.width,placementSpace(doc,c).height),row=store.get(c.id)!
      row.set('folder',folder.folder);row.set('x',point.x);row.set('y',point.y)
      if(row.has('seed')){row.delete('seed');row.set('arranged',true)}
    }
    deleteBoardPlacements(doc,[id])
  },imageOrigin)
  return children.map(c=>c.id)
}

type BoardReference={key:string;id:string;name:string}
function seedBoard(doc:Y.Doc,folder:string,assets:VisualAsset[],all:BoardPlacement[],references:BoardReference[]=[],prune=true,layout:BoardArrangement=compactGrid,origin?:Point){
  const inside=all.filter(c=>c.folder===folder),seed=folder||'@root-board'
  const parent=projectPlacements(doc).get(folder),scopeScene=String(parent?.get('scopeScene')||parent?.get('sourceScene')||'')
  const nextSlot=boardSlots(origin?[]:inside.map(c=>placementSpace(doc,c)),layout,origin)
  const members=assets.filter(a=>a.category!=='Scene'),wanted=new Set(members.map(a=>a.key)),wantedImages=new Set(references.map(i=>i.id))
  const store=projectPlacements(doc),reactions=new Set(doc.getMap<string>('artReactions').values())
  let removed=0
  for(const c of all){
    if(!prune||c.seed!==seed||(c.kind==='asset'?wanted.has(c.key):c.kind==='reference'?wantedImages.has(c.imageId):true))continue
    const row=store.get(c.id)
    if(!row)continue
    if(c.folder!==folder||c.text||row.get('arranged')||reactions.has(c.id))row.delete('seed')
    else{store.delete(c.id);removed++}
  }
  const linked=new Set(all.filter(c=>c.kind==='asset'&&(c.folder===folder||c.seed===seed)).map(c=>c.key))
  let count=0
  for(const asset of [...members].sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name))){
    if(linked.has(asset.key))continue
    const id='board-link:'+JSON.stringify([folder,asset.key])
    // Renames update the source key on the shared card. An old name can later be
    // reused for a different production item without overwriting its predecessor.
    let key=id;while(store.has(key))key+='~'
    const photo=imagesFor(doc,asset.key)[0],description=itemDescription(doc,asset.key)
    const point=nextSlot(212,66+22*Math.ceil(description.length/28)+(photo?pictureHeight(doc,photo,212):0))
    insert(doc,key,point,'asset',folder,'',212,{key:asset.key,fallback:asset.name,seed,scopeScene})
    inside.push({id:key,kind:'asset',key:asset.key,imageId:'',width:212,text:'',folder,sourceScene:'',department:'',fallback:asset.name,seed,scopeScene,...point})
    linked.add(asset.key);count++
  }
  const pinned=new Set(all.filter(c=>c.kind==='reference'&&(c.folder===folder||c.seed===seed)).map(c=>c.imageId))
  for(const ref of references){
    if(pinned.has(ref.id))continue
    const id='board-image:'+JSON.stringify([folder,ref.id])
    if(store.has(id))continue
    const photo=ref.key==='@dream'?dreamReferencesFor(doc).find(i=>i.id===ref.id):imagesFor(doc,ref.key).find(i=>i.id===ref.id)
    const point=nextSlot(212,49+(photo?pictureHeight(doc,photo,212):212))
    insert(doc,id,point,'reference',folder,'',212,{key:ref.key,imageId:ref.id,fallback:ref.name,seed,scopeScene})
    inside.push({id,kind:'reference',key:ref.key,imageId:ref.id,width:212,text:'',folder,sourceScene:'',department:'',fallback:ref.name,seed,scopeScene,...point})
    pinned.add(ref.id);count++
  }
  return {count,removed}
}
export type BoardPopulation={group:'scenes'|'sceneCards'|'departments'|'sceneDepartments'|'cards'|'lists';category?:string;sceneId?:string;imagesOnly?:boolean;stageFilter?:string;arrangement?:BoardArrangement}
export function groupMembers(doc:Y.Doc,category?:string,sceneId?:string,stageFilter=''){
  const inventory=visualInventory(doc)
  return [...(sceneId?inventory.byScene.get(sceneId)||[]:inventory.items.values())]
    .filter(a=>a.category!=='Scene'&&(!category||a.category===category)&&(!stageFilter||matchesStageFilter(doc,a.key,stageFilter)))
    .sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name,undefined,{numeric:true})||a.key.localeCompare(b.key))
}
function groupReferences(doc:Y.Doc,members:VisualAsset[],scene:string,category:string,includeGeneral=false,stageFilter=''):BoardReference[]{
  const images=members.flatMap(a=>imagesFor(doc,a.key))
  if(stageFilter)return [...new Map(images.map(ref=>[ref.id,{key:ref.sourceOwner||ref.owner,id:ref.id,name:ref.title||ref.name}])).values()]
  if(!category||category==='Art'){
    const ids=scene?[scene]:includeGeneral?[...sceneFolderTitles(doc).keys()]:[]
    for(const id of ids)images.push(...imagesFor(doc,sceneKey(id)))
    if(includeGeneral&&!scene&&(!category||category==='Art'))images.push(...imagesFor(doc,boardImageOwner))
  }
  if(scene){
    const inventory=visualInventory(doc).items
    for(const usage of artworkBindings(doc).values()){
      if(usage.scene!==scene||(category&&inventory.get(usage.owner)?.category!==category))continue
      const image=imagesFor(doc,usage.owner).find(row=>row.id===usage.imageId);if(image)images.push(image)
    }
  }
  const assigned=doc.getMap<string>('artworkDepartments')
  if(category&&assigned.size){
    const scoped=scene?new Set(sceneArt(doc,scene).map(r=>r.id)):undefined
    const byId=artworkById(doc)
    for(const [id,dept] of assigned){
      if(dept!==category||scoped&&!scoped.has(id))continue
      const ref=byId.get(id);if(ref)images.push(ref)
    }
  }
  const all=[...images.map(ref=>({key:ref.sourceOwner||ref.owner,id:ref.id,name:ref.title||ref.name})),...dreamReferencesFor(doc,category||undefined,scene||undefined).map(ref=>({key:'@dream',id:ref.id,name:ref.title||ref.name}))]
  return [...new Map(all.map(r=>[r.id,r])).values()]
}
export function propagateSceneFolders(doc:Y.Doc,parent='',options:BoardPopulation={group:'scenes'},origin?:Point){
  const all=placements(doc),titles=sceneFolderTitles(doc),inv=visualInventory(doc),store=projectPlacements(doc)
  let folders=0,items=0,removed=0
  const occupied=all.filter(c=>c.folder===parent).map(c=>({x:c.x,y:c.y,width:c.width,height:c.height}))
  const stageFilter=options.stageFilter||''
  const nextSlot=boardSlots(origin?[]:occupied,options.arrangement,origin),category=options.category||'',scope=options.sceneId||''
  if(options.group==='sceneCards'){
    const already=new Set(all.filter(card=>card.folder===parent&&card.kind==='asset').map(card=>card.key))
    doc.transact(()=>{for(const [scene,title] of titles){
      if(scope&&scope!==scene||already.has(sceneKey(scene)))continue
      if((category||stageFilter)&&!groupMembers(doc,category,scene,stageFilter).length)continue
      const id='board-scene-card:'+JSON.stringify([parent,scene])
      // A previously propagated card can have been moved or detached.
      insert(doc,store.has(id)?crypto.randomUUID():id,nextSlot(260,250),'asset',parent,'',260,{key:sceneKey(scene),scopeScene:scene,fallback:title})
      items++
    }},imageOrigin)
    return {folders,items}
  }
  if(options.group==='lists'){
    doc.transact(()=>{for(const department of category?[category]:activeDepartments(doc)){
      const members=groupMembers(doc,department,scope,stageFilter),refs=groupReferences(doc,members,scope,department,true,stageFilter)
      if(!category&&!members.length&&!refs.length)continue
      const id='board-list:'+JSON.stringify([parent,department,scope,options.imagesOnly?'images':'both',...(stageFilter?[stageFilter]:[])])
      if(store.has(id))continue
      const count=(options.imagesOnly?0:members.length)+refs.length
      insert(doc,id,nextSlot(260,150+count*26),'list',parent,'',260,{department,scopeScene:scope,listContents:options.imagesOnly?'images':'both',listStageFilter:stageFilter})
      if(options.arrangement)setListArrangement(doc,id,options.arrangement)
      items++
    }},imageOrigin)
    return {folders,items}
  }
  if(options.group==='departments'||options.group==='cards'){
    const departments=category?[category]:activeDepartments(doc)
    const sets=options.group==='cards'?['']:departments
    doc.transact(()=>{for(const group of sets){
      const cat=group||category,members=groupMembers(doc,cat,scope,stageFilter),refs=groupReferences(doc,members,scope,cat,true,stageFilter)
      if(group&&!members.length&&!refs.length)continue
      const id=group?departmentFolderId(parent,group,scope):parent
      if(group&&!store.has(id)){const pos=nextSlot(212,182);insert(doc,id,pos,'folder',parent,'',212,{department:group,scopeScene:scope,fallback:departmentName(doc,group)});occupied.push({...pos,width:212,height:undefined});folders++}
      const change=seedBoard(doc,id,options.imagesOnly?[]:members,all,refs,false,options.arrangement,group?undefined:origin);items+=change.count
    }},imageOrigin)
    return {folders,items,...(removed?{removed}:{})}
  }
  doc.transact(()=>{for(const [scene,title] of titles){
    if(scope&&scope!==scene)continue
    const members=(inv.byScene.get(scene)||[]).filter(a=>a.category!=='Scene'&&(!category||a.category===category)&&(!stageFilter||matchesStageFilter(doc,a.key,stageFilter))),refs=groupReferences(doc,members,scene,category,false,stageFilter)
    if((category||stageFilter)&&!members.length&&!refs.length)continue
    const id=parent?'board-scene:'+JSON.stringify([parent,scene]):'board-scene:'+scene
    const row=store.get(id)
    if(!row){const pos=nextSlot(212,182);insert(doc,id,pos,'folder',parent,'',212,{sourceScene:scene,fallback:title});occupied.push({...pos,width:212,height:undefined});folders++}
    else if(row.get('fallback')!==title)row.set('fallback',title)
    if(options.group==='sceneDepartments'){
      const inside=all.filter(c=>c.folder===id).map(c=>placementSpace(doc,c)),slot=boardSlots(inside,options.arrangement)
      for(const cat of category?[category]:activeDepartments(doc)){
        const group=members.filter(c=>c.category===cat),art=groupReferences(doc,group,scene,cat,false,stageFilter)
        if(!group.length&&!art.length)continue
        const deptId=departmentFolderId(id,cat,scene)
        if(!store.has(deptId)){const pos=slot(212,182);insert(doc,deptId,pos,'folder',id,'',212,{department:cat,scopeScene:scene,fallback:departmentName(doc,cat)});folders++}
        items+=seedBoard(doc,deptId,options.imagesOnly?[]:group,all,art,false,options.arrangement).count
      }
    }else{
      const change=seedBoard(doc,id,options.imagesOnly?[]:members,all,refs,!category&&!options.imagesOnly&&!stageFilter,options.arrangement)
      items+=change.count;removed+=change.removed
    }
  }},imageOrigin)
  return {folders,items,...(removed?{removed}:{})}
}
export const departmentFolderId=(parent:string,category:string,scene='')=>'board-department:'+JSON.stringify(scene?[parent,category,scene]:[parent,category])
export const departmentCanvasId=(mode:DepartmentBoardMode,category:string,scene:string)=>mode==='mood'&&category?departmentFolderId('',category,scene):'board-canvas:'+JSON.stringify([mode,category,scene])
export type DepartmentSource={key:string;imageId:string;width:number;point:Point}
type CanvasSeed={rows:BoardPlacement[];seen:string[];needsSync:boolean}

export function initialCanvasPlacements(doc:Y.Doc,root:string,mode:DepartmentBoardMode,category:string,scene:string,items:DepartmentSource[]):CanvasSeed{
  const store=projectPlacements(doc),record=store.get(root)
  const seen=doc.getMap<boolean>('departmentCanvasSources'),unseen:string[]=[],rows:BoardPlacement[]=[]
  const idFor=(item:DepartmentSource)=>'board-scope:'+JSON.stringify([root,item.key,item.imageId])
  const fresh=items.filter(item=>!seen.has(idFor(item)))
  if(record?.get('sourceTracking')&&!fresh.length)return {rows,seen:unseen,needsSync:false}
  const all=placements(doc)
  const defaults={text:'',imageId:'',key:'',width:212,sourceScene:'',department:'',fallback:'',seed:'',folder:root,scopeScene:scene}
  if(!record)rows.push({...defaults,id:root,kind:'folder',folder:'',department:category,text:mode==='dream'?[category&&departmentName(doc,category),'Dreamboard'].filter(Boolean).join(' · '):'',fallback:'Moodboard',...nextBoardSlot(all.filter(c=>!c.folder))})
  const existing=all.filter(c=>c.folder===root)
  const occupied=existing.map(c=>placementSpace(doc,c)),slot=boardSlots(occupied)
  const beforeAdoption=record?.get('departmentCanvas')&&!record?.get('sourceTracking')
  const matches=new Set(existing.map(c=>JSON.stringify([c.key,c.imageId])))
  for(const card of existing){
    if(card.kind==='asset'){
      const cover=assetCover(doc,card.key)
      if(cover)matches.add(JSON.stringify([card.key,cover.id]))
    }
  }
  for(const item of fresh){
    const id=idFor(item)
    unseen.push(id)
    if(beforeAdoption||store.has(id)||matches.has(JSON.stringify([item.key,item.imageId])))continue
    const row:BoardPlacement={...defaults,id,kind:item.imageId?'reference':'asset',key:item.key,imageId:item.imageId,width:item.width,...item.point}
    if(record?.get('sourceTracking')){
      const size=placementSpace(doc,row)
      Object.assign(row,slot(row.width,size.height))
      occupied.push({...row,height:size.height})
    }
    rows.push(row)
  }
  return {rows,seen:unseen,needsSync:!record?.get('sourceTracking')||!!unseen.length}
}

export function syncDepartmentCanvas(doc:Y.Doc,root:string,mode:DepartmentBoardMode,category:string,scene:string,seed:CanvasSeed){
  const store=projectPlacements(doc)
  for(const row of seed.rows){
    if(store.has(row.id))continue
    insert(doc,row.id,row,row.kind,row.folder,row.text,row.width,{key:row.key,imageId:row.imageId,department:row.department,scopeScene:scene,fallback:row.fallback})
  }
  const record=store.get(root)
  if(!record)return
  if(!record.get('sourceTracking')){
    record.set('departmentCanvas',true);record.set('sourceTracking',true);record.set('canvasMode',mode);record.set('canvasDepartment',category)
  }
  const seen=doc.getMap<boolean>('departmentCanvasSources')
  for(const id of seed.seen)seen.set(id,true)
}

export function receiveBoardLink(doc:Y.Doc,point:Point,link:BoardLink,folder='',layout:BoardDropStyle='folder',arrangement:BoardArrangement=compactGrid){
  if(!boardLinkExists(doc,link))return ''
  if(link.key==='@shortcut')return createBoardShortcut(doc,link.ids?.[0]||'',folder,point)
  if(link.key==='@placements')return movePlacements(doc,link.ids||[],folder,point)[0]||''
  if(link.key!=='@department')return placeCard(doc,point,link,'',212,folder)
  const department=link.department!,scene=link.sceneId||'',stage=link.stageFilter||'',members=groupMembers(doc,department,scene,stage)
  if(layout==='list'){
    const id=createBoardTool(doc,'list',folder,point,'',{department,scopeScene:scene,listStageFilter:stage})
    setListArrangement(doc,id,arrangement)
    return id
  }
  if(layout==='grid')arrangement={...arrangement,direction:'grid'}
  if(layout==='cards'||layout==='grid'){
    const created:string[]=[],next=boardSlots([],arrangement,point)
    doc.transact(()=>members.forEach(a=>{
      const image=imagesFor(doc,a.key)[0],height=66+22*Math.ceil(itemDescription(doc,a.key).length/28)+(image?pictureHeight(doc,image,212):0)
      created.push(placeCard(doc,next(212,height),{key:a.key,sceneId:scene},'',212,folder))
    }),imageOrigin)
    return created[0]||''
  }
  const source=stage?'board-filtered-folder:'+JSON.stringify([folder,department,scene,stage]):departmentCanvasId('mood',department,scene)
  const all=placements(doc),previous=all.find(c=>c.id===source)
  if(source===folder||previous&&entersOwnBoard(all,new Set([source]),folder))return ''
  let id=source
  doc.transact(()=>{
    if(!previous)insert(doc,source,point,'folder',folder,'',212,{department,scopeScene:scene,fallback:departmentName(doc,department),listStageFilter:stage})
    else if(previous.folder!==folder)id=all.find(c=>c.folder===folder&&c.shortcutOf===source)?.id||createBoardShortcut(doc,source,folder,point)
    if(id)seedBoard(doc,source,members,all,[],false,arrangement)
  },imageOrigin)
  return id
}

export type BoardDropStyle='folder'|'cards'|'grid'|'list'
export function createBoardTool(doc:Y.Doc,kind:'list'|'frame'|'slot',folder:string,at:Point,title='',extras:Record<string,string>={}){
  const id=crypto.randomUUID()
  doc.transact(()=>insert(doc,id,at,kind,folder,title,kind==='list'?260:212,extras),imageOrigin)
  return id
}
export function withFrameMembers(all:BoardPlacement[],ids:Iterable<string>){
  const selected=new Set(ids)
  for(const c of all)if(c.frame&&selected.has(c.frame))selected.add(c.id)
  return selected
}
export function framePlacements(doc:Y.Doc,folder:string,members:BoardPlacement[]){
  const valid=members.filter(c=>c.folder===folder&&c.kind!=='frame'&&projectPlacements(doc).has(c.id))
  if(!valid.length)return ''
  let id=''
  doc.transact(()=>{
    id=createBoardTool(doc,'frame',folder,{x:Math.min(...valid.map(c=>c.x)),y:Math.min(...valid.map(c=>c.y))},'Frame')
    for(const c of valid)projectPlacements(doc).get(c.id)!.set('frame',id)
  },imageOrigin)
  return id
}

export type BoardListRow={id:string;name:string;link?:BoardLink;entry?:string}
export function listRows(doc:Y.Doc,list:BoardPlacement,children:BoardPlacement[]):BoardListRow[]{
  const inventory=visualInventory(doc).items,seen=new Set<string>()
  const live=!!list.department||list.listSource==='production'
  const members=live?groupMembers(doc,list.department,list.scopeScene,list.listStageFilter).filter(a=>!isBoardListCategory(a.category)):[]
  const rows:BoardListRow[]=list.listContents==='images'?[]:members.map(a=>({id:a.key,name:a.category==='Cast'?presentationName(a.name):displayAssetName(a.category,a.name),link:{key:a.key,sceneId:list.scopeScene}}))
  if(live&&list.listContents)for(const ref of groupReferences(doc,members,list.scopeScene||'',list.department,true,list.listStageFilter))rows.push({id:ref.id,name:ref.name,link:{key:ref.key,imageId:ref.id,sceneId:list.scopeScene}})
  for(const row of rows)seen.add(row.id)
  const images=artworkById(doc)
  for(const c of [...children].sort((a,b)=>a.y-b.y||a.id.localeCompare(b.id))){
    const id=c.imageId||c.key
    const repeat=projectPlacements(doc).get(c.id)?.get('listRepeat')===true
    if(!repeat&&seen.has(id))continue
    if(!repeat)seen.add(id)
    const ref=c.imageId?images.get(c.imageId):undefined
    rows.push({id:repeat?'entry:'+c.id:id,name:ref?.title||ref?.name||inventory.get(c.key)?.name||c.fallback||'Unavailable item',link:{key:c.key,imageId:c.imageId||undefined,sceneId:c.scopeScene},entry:c.id})
  }
  const listData=projectPlacements(doc).get(list.id)
  return rows.filter(row=>!listData?.get('listOmit:'+row.id)&&(!list.listStageFilter||!row.entry||!row.link||matchesStageFilter(doc,row.link.key,list.listStageFilter)))
}
function notifyListChange(doc:Y.Doc,id:string,message:string){
  const writer=contentWriter(doc),channel=doc.getMap<string>('listChannel').get(id)
  if(writer&&channel)postBoardThread(doc,{kind:'project',groupId:channel,boardCardId:id},message,writer)
}
export function removeBoardListEntry(doc:Y.Doc,listId:string,row:BoardListRow){
  const list=projectPlacements(doc).get(listId)
  if(list?.get('kind')!=='list')return
  doc.transact(()=>{
    if(row.entry)deleteBoardPlacements(doc,[row.entry])
    else list.set('listOmit:'+row.id,true)
    notifyListChange(doc,listId,'Removed '+row.name+' from '+String(list.get('text')||'list'))
  },imageOrigin)
}
export function duplicateBoardListEntry(doc:Y.Doc,listId:string,row:BoardListRow){
  if(projectPlacements(doc).get(listId)?.get('kind')!=='list')return
  const entries=placements(doc).filter(c=>c.folder===listId)
  const y=entries.reduce((next,c)=>Math.max(next,c.y+1),0)
  doc.transact(()=>{
    const id=placeCard(doc,{x:0,y},row.link,row.link?'':row.name,212,listId)
    if(row.link)projectPlacements(doc).get(id)?.set('listRepeat',true)
    notifyListChange(doc,listId,'Duplicated '+row.name)
  },imageOrigin)
}
export function addBoardListEntries(doc:Y.Doc,listId:string,values:(string|BoardLink)[]){
  if(projectPlacements(doc).get(listId)?.get('kind')!=='list')return
  const all=placements(doc),list=all.find(c=>c.id===listId)!
  const entries=all.filter(c=>c.folder===listId)
  const existing=new Set(listRows(doc,{...list,listStageFilter:''},entries).map(r=>r.link?.imageId||r.link?.key||r.id))
  const category=list.entryDepartment||list.department||boardListCategory(listId)
  const planned=doc.getMap<string>('sheetItems'),inventory=visualInventory(doc).items
  const known=new Map([...inventory.values()].filter(a=>a.category===category).map(a=>[normalizedName(a.name),a.key]))
  let order=entries.reduce((index,c)=>Math.max(index,c.y+1),0)
  const added:string[]=[]
  doc.transact(()=>{for(const input of values){
    const typed=typeof input==='string'
    let value:BoardLink
    if(typed){
      const name=input.trim().replace(/\s+/gu,' '),fold=normalizedName(name)
      if(!name)continue
      let key=known.get(fold)
      if(!key){
        if(isBoardListCategory(category)){
          key=assetKey(category,fold)
          for(let i=2;planned.has(key)||inventory.has(key);i++)key=assetKey(category,JSON.stringify([fold,i]))
          planned.set(key,name);keepListCategoryName(doc,listId)
        }else key=addSheetItem(doc,category,name,list.scopeScene||'')
        if(!key)continue
        known.set(fold,key)
      }
      if(isBoardListCategory(category)&&list.scopeScene&&inventory.has(sceneKey(list.scopeScene)))assignNewSceneAppearance(doc,key,planned.get(key)||inventory.get(key)?.name||name,list.scopeScene)
      value={key,sceneId:list.scopeScene}
    }else value=input
    const id=value.imageId||value.key
    if(projectPlacements(doc).get(listId)?.has('listOmit:'+id)){
      projectPlacements(doc).get(listId)!.delete('listOmit:'+id)
      if(listRows(doc,list,entries).some(row=>row.id===id)){existing.add(id);continue}
    }
    if(existing.has(id)||value.key.startsWith('@')&&!value.imageId||!typed&&!boardLinkExists(doc,value))continue
    existing.add(id)
    let entry='board-list-entry:'+JSON.stringify([listId,id])
    while(projectPlacements(doc).has(entry))entry+='~'
    insert(doc,entry,{x:0,y:order++},value.imageId?'reference':'asset',listId,'',212,{key:value.key,imageId:value.imageId||'',scopeScene:value.sceneId||'',fallback:inventory.get(value.key)?.name||planned.get(value.key)||''})
    added.push(planned.get(value.key)||inventory.get(value.key)?.name||'item')
  }if(added.length)notifyListChange(doc,listId,'Added '+added.join(', ')+' to '+(list.text||'list'))},imageOrigin)
}
export function listArrangement(doc:Y.Doc,listId:string):BoardArrangement{
  const value=projectPlacements(doc).get(listId)?.get('listArrangement') as BoardArrangement|undefined
  if(!value||!['grid','row','column'].includes(value.direction))return compactGrid
  const bounded=(n:number)=>Math.max(1,Math.min(12,Math.round(n)||3))
  return {direction:value.direction,columns:bounded(value.columns),...(value.rows?{rows:bounded(value.rows)}:{})}
}
export function setListArrangement(doc:Y.Doc,listId:string,arrangement:BoardArrangement){
  const row=projectPlacements(doc).get(listId)
  if(row?.get('kind')==='list')doc.transact(()=>row.set('listArrangement',arrangement),imageOrigin)
}
export type ListOutput='cards'|'stickers'
export const listOutput=(doc:Y.Doc,listId:string):ListOutput=>projectPlacements(doc).get(listId)?.get('listOutput')==='stickers'?'stickers':'cards'
export function setListOutput(doc:Y.Doc,listId:string,mode:ListOutput){
  const row=projectPlacements(doc).get(listId)
  if(row?.get('kind')==='list')doc.transact(()=>row.set('listOutput',mode),imageOrigin)
}
export function spreadBoardList(doc:Y.Doc,listId:string,folder:string,arrangement:BoardArrangement=listArrangement(doc,listId),mode:ListOutput=listOutput(doc,listId),placement?:BoardPlacement){
  const all=placements(doc),list=all.find(c=>c.id===listId&&c.kind==='list')
  if(!list||(folder&&!all.some(c=>c.id===folder&&c.kind==='folder')))return []
  const rows=listRows(doc,list,all.filter(c=>c.folder===listId)),dest=all.filter(c=>c.folder===folder)
  const seeded=new Set<string>()
  for(const c of dest){
    if((c.presentation==='sticker')!==(mode==='stickers'))continue
    const token=projectPlacements(doc).get(c.id)?.get('listOrigin')
    if(typeof token!=='string')continue
    const prefix='['+JSON.stringify(listId)+','
    if(!token.startsWith(prefix))continue
    seeded.add(token)
    if(c.key&&!token.startsWith(prefix+'"entry:'))seeded.add(JSON.stringify([listId,c.imageId||c.key]))
  }
  const anchor=placement||list
  const next=boardSlots(dest.map(c=>placementSpace(doc,c)),arrangement,folder===anchor.folder?{x:anchor.x+anchor.width+24,y:anchor.y}:{x:24,y:24})
  const ids:string[]=[]
  doc.transact(()=>{for(const r of rows){
    const token=JSON.stringify([listId,r.id])
    if(seeded.has(token))continue
    const ref=r.link?.imageId?artworkById(doc).get(r.link.imageId):r.link?imagesFor(doc,r.link.key)[0]:undefined
    const pt=next(212,mode==='stickers'?85+18*Math.ceil((r.link?itemDescription(doc,r.link.key):'').length/25):ref?pictureHeight(doc,ref,212)+85:Math.max(100,40+22*Math.ceil(r.name.length/26)))
    let id='board-list-card:'+JSON.stringify([folder,listId,r.id,...(mode==='stickers'?[mode]:[])])
    while(projectPlacements(doc).has(id))id+='~'
    insert(doc,id,pt,r.link?.imageId?'reference':r.link?'asset':'note',folder,r.link?'':r.name,212,{key:r.link?.key||'',imageId:r.link?.imageId||'',scopeScene:r.link?.sceneId||'',listOrigin:token,presentation:mode==='stickers'?'sticker':'',fallback:r.name});ids.push(id)
  }},imageOrigin)
  return ids
}
