import type * as Y from 'yjs'
import {isBoardListCategory} from './boardListCatalog'
import {activeDepartments} from './departments'
import {normalizedName} from './catalog'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'
import {addSheetItem} from './sheetData'
import {visualInventory} from './visualAssets'

export function changeItemDepartment(doc:Y.Doc,key:string,category:string){
  if(!writableDiscussion(doc))return 'Editing is unavailable.'
  const inventory=visualInventory(doc),item=inventory.items.get(key)
  if(!item||item.category==='Scene')return 'This item is unavailable.'
  if(category===item.category)return ''
  if([...inventory.items.values()].some(other=>other.key!==key&&other.category===category&&normalizedName(other.name)===normalizedName(item.name)))
    return 'An item with this name already belongs to that department.'
  const original:string=JSON.parse(key)[0]
  if(!(isBoardListCategory(original)&&category===original)&&!activeDepartments(doc).includes(category))return 'Choose an existing department.'
  doc.transact(()=>{
    const overrides=doc.getMap<string>('itemDepartments')
    if(original===category)overrides.delete(key)
    else overrides.set(key,category)
    // Keep an item in production even if the script later loses its last mention.
    doc.getMap<string>('sheetItems').set(key,item.name)
  },editorOrigin)
  return ''
}

export function assignPerformer(doc:Y.Doc,characterKey:string,entered:string){
  if(!writableDiscussion(doc))return ''
  const names=visualInventory(doc).items,character=names.get(characterKey)
  if(!character||character.category!=='Cast')return ''
  const name=entered.trim().replace(/\s+/g,' ')
  if(name.length>120||name&&!activeDepartments(doc).includes('Actors'))return ''
  const mapping=doc.getMap<string>('castPerformers')
  const existing=[...names.values()].find(item=>item.category==='Actors'&&normalizedName(item.name)===normalizedName(name))
  let result=''
  doc.transact(()=>{
    if(!name){mapping.delete(characterKey);return}
    result=existing?.key||addSheetItem(doc,'Actors',name,'')
    if(result)mapping.set(characterKey,result)
  },editorOrigin)
  return result
}
