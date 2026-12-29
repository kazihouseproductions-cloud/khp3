import type * as Y from 'yjs'
import {setCell} from './sheetData'

export function itemDescription(doc:Y.Doc,assetKey:string):string{
  return doc.getMap<string>('sheetCells').get(JSON.stringify([assetKey,'Description']))||''
}
export function setItemDescription(doc:Y.Doc,assetKey:string,value:string){
  setCell(doc,assetKey,'Description',value)
}

