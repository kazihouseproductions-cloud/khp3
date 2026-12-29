import type * as Y from 'yjs'
import {editorOrigin} from './model'

export const marginCardKey=(scene:string,id:string)=>JSON.stringify([scene,id])
export const removedMarginCards=(doc:Y.Doc)=>doc.getMap<string>('removedMarginCards')

export type MarginRemoval={token:string;keys:string[];undoItem:unknown}

export function removeMarginCards(doc:Y.Doc,keys:Iterable<string>,manager?:Y.UndoManager|null):MarginRemoval|undefined{
  const hidden=removedMarginCards(doc),visible=[...new Set(keys)].filter(key=>!hidden.has(key))
  if(!visible.length)return
  const token=crypto.randomUUID(),previous=manager?.undoStack.at(-1)
  manager?.stopCapturing()
  doc.transact(()=>{for(const key of visible)hidden.set(key,token)},editorOrigin)
  manager?.stopCapturing()
  const latest=manager?.undoStack.at(-1)
  return {token,keys:visible,undoItem:latest!==previous?latest:undefined}
}

export function restoreMarginCards(doc:Y.Doc,keys:Iterable<string>,manager?:Y.UndoManager|null){
  const hidden=removedMarginCards(doc),removed=[...new Set(keys)].filter(key=>hidden.has(key))
  if(!removed.length)return
  manager?.stopCapturing()
  doc.transact(()=>{for(const key of removed)hidden.delete(key)},editorOrigin)
  manager?.stopCapturing()
}

export function undoMarginRemoval(doc:Y.Doc,action:MarginRemoval,manager?:Y.UndoManager|null){
  const hidden=removedMarginCards(doc),owned=action.keys.filter(key=>hidden.get(key)===action.token)
  if(!owned.length)return
  if(manager&&action.undoItem&&manager.undoStack.at(-1)===action.undoItem&&owned.length===action.keys.length){
    manager.undo()
  }else{
    // A newer edit, including another writer's removal, must survive this button.
    restoreMarginCards(doc,owned,manager)
  }
}
