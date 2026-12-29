import * as Y from 'yjs'
import {imageOrigin} from './visualAssets'
import type {DepartmentBoardMode} from './dreamReferences'

const visibility=(doc:Y.Doc)=>doc.getMap<boolean>('departmentBoardVisibility')
const scopeKey=(mode:DepartmentBoardMode,department:string,scene:string)=>JSON.stringify([mode,department,scene])
export function departmentBoardVisibility(doc:Y.Doc,mode:DepartmentBoardMode,department:string,scene:string){
  const scope=scopeKey(mode,department,scene),rows=visibility(doc),prefix=scope+'/'
  const isVisible=(id:string)=>rows.get(prefix+id)??(rows.get(scope)!==false)
  const restored=()=>doc.transact(()=>{
    rows.delete(scope)
    for(const key of [...rows.keys()])if(key.startsWith(prefix))rows.delete(key)
  },imageOrigin)
  return {
    isVisible,
    hasHidden:()=>rows.get(scope)===false||[...rows].some(([key,value])=>key.startsWith(prefix)&&!value),
    restore:restored,
    show(id:string){if(!isVisible(id))rows.set(prefix+id,true)},
    remove(ids:Iterable<string>){doc.transact(()=>{for(const id of ids)rows.set(prefix+id,false)},imageOrigin)},
    clear(){doc.transact(()=>{rows.set(scope,false);for(const key of [...rows.keys()])if(key.startsWith(prefix))rows.delete(key)},imageOrigin)}
  }
}
