import type * as Y from 'yjs'

const prefix='@board-list/'
export const boardListCategory=(list:string)=>prefix+list
export const isBoardListCategory=(category:string)=>category.startsWith(prefix)
export const boardListId=(category:string)=>isBoardListCategory(category)?category.slice(prefix.length):''
const placements=(doc:Y.Doc)=>doc.getMap<Y.Map<unknown>>('projectMoodPlacements')
const labels=(doc:Y.Doc)=>doc.getMap<string>('boardListCategoryNames')
export function listCategoryName(doc:Y.Doc,category:string){
  const id=boardListId(category),list=placements(doc).get(id)
  return String(list?.get('text')||'').trim()||String(list?.get('department')||'').trim()||labels(doc).get(id)||'List'
}
export function keepListCategoryName(doc:Y.Doc,listId:string){
  const title=listCategoryName(doc,boardListCategory(listId))
  if(labels(doc).get(listId)!==title)labels(doc).set(listId,title)
}
// Earlier boards stored typed list entries as notes. Their placement IDs already
// identify them across peers and can serve as stable production item IDs.
export function legacyListItem(doc:Y.Doc,id:string,row:Y.Map<unknown>){
  if(row.get('kind')!=='note')return undefined
  const listId=String(row.get('folder')||''),name=String(row.get('text')||'').trim()
  if(!name||placements(doc).get(listId)?.get('kind')!=='list')return undefined
  const category=boardListCategory(listId)
  return {category,id,listId,name,key:JSON.stringify([category,id])}
}
export function itemListNames(doc:Y.Doc,itemKey:string){
  const lists=new Set<string>(),store=placements(doc)
  for(const row of store.values()){
    const listId=String(row.get('folder')||'')
    if(row.get('key')!==itemKey||!listId)continue
    const list=store.get(listId)
    if(list?.get('kind')==='list'&&!list.get('listOmit:'+itemKey))lists.add(listCategoryName(doc,boardListCategory(listId)))
  }
  return lists
}
