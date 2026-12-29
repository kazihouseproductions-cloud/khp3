import type * as Y from 'yjs'
import {isBoardListCategory,listCategoryName} from './boardListCatalog'
import {breakdownCategory,categoriesFor,departmentRemoved,normalizedName} from './catalog'
import {editorOrigin} from './model'
import {visualInventory} from './visualAssets'

const base=['Cast','Props','Locations']
/** Production-facing labels can change while built-in department IDs, tags and saved sheet settings stay stable. */
export function departmentName(doc:Y.Doc,category:string){
  if(isBoardListCategory(category))return listCategoryName(doc,category)
  const label=doc.getMap<string>('departmentNames').get(normalizedName(category))
  return label?.trim()||category
}

export function activeDepartments(doc:Y.Doc){
  const active=new Set(base)
  for(const value of doc.getMap<string>('breakdownCategories').values())if(value)active.add(breakdownCategory(value))
  for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags')){const category=breakdownCategory(String(tag.get('category')||''));if(category)active.add(category)}
  for(const asset of visualInventory(doc).items.values())if(asset.category!=='Scene'&&!isBoardListCategory(asset.category))active.add(breakdownCategory(asset.category))
  const positions=doc.getMap<number>('departmentOrder')
  const list=[...new Set([...base,...categoriesFor(doc),...active])].filter(id=>active.has(id)&&!departmentRemoved(doc,id)&&(!/^locations?$/i.test(departmentName(doc,id))||id==='Locations'))
  return list.sort((a,b)=>(positions.get(a)??Infinity)-(positions.get(b)??Infinity))
}

export function reorderDepartment(doc:Y.Doc,from:string,to:string,after:boolean){
  const current=activeDepartments(doc)
  if(from===to||!current.includes(from)||!current.includes(to))return
  const next=current.filter(name=>name!==from)
  const index=next.indexOf(to)+(after?1:0)
  next.splice(index,0,from)
  if(next.every((id,i)=>current[i]===id))return
  const positions=doc.getMap<number>('departmentOrder')
  doc.transact(()=>{
    let high=Math.max(0,...[...positions.values()].filter(Number.isFinite))
    for(const name of current)if(!positions.has(name)){high+=1024;positions.set(name,high)}
    const left=index>0?positions.get(next[index-1])!:undefined
    const right=index+1<next.length?positions.get(next[index+1])!:undefined
    const rank=left===undefined?right!-1024:right===undefined?left+1024:(left+right)/2
    if(Number.isFinite(rank)&&rank!==left&&rank!==right)positions.set(from,rank)
    else next.forEach((name,i)=>positions.set(name,(i+1)*1024))
  },editorOrigin)
}

export function renameDepartment(doc:Y.Doc,category:string,raw:string){
  const label=raw.trim().replace(/\s+/g,' '),key=normalizedName(label)
  if(!key||label.length>80)return 'Enter a department name of up to 80 characters.'
  if(['SCENE','SCENE BREAKDOWN','MASTER SHEET','ALTERNATE DIALOGUE','DREAM BOARD'].includes(key))return 'This name is already used for a workspace view.'
  const catalog=new Set([...categoriesFor(doc,true),...activeDepartments(doc)])
  if([...catalog].some(id=>id!==category&&(normalizedName(departmentName(doc,id))===key||normalizedName(id)===key)))return 'Another department already uses this name.'
  const names=doc.getMap<string>('departmentNames')
  doc.transact(()=>{if(label===category)names.delete(normalizedName(category));else names.set(normalizedName(category),label)},editorOrigin)
  return ''
}

// The registry controls availability. Source text, artwork and existing links stay
// intact so removing a department is reversible, including after reopening a project.
export function removeDepartment(doc:Y.Doc,category:string){
  if(!activeDepartments(doc).includes(category))return false
  doc.transact(()=>doc.getMap<string>('removedDepartments').set(normalizedName(category),category),editorOrigin)
  return true
}
