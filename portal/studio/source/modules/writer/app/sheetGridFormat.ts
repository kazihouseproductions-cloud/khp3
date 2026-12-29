import type * as Y from 'yjs'
import {editorOrigin} from './model'

export type HorizontalAlign='left'|'center'|'right'
export type VerticalAlign='top'|'middle'|'bottom'
export type GridPoint={row:string;column:string}
export type GridSelection=({kind:'cell'}&GridPoint)|{kind:'range';rows:string[];columns:string[]}|{kind:'rows';rows:string[]}|{kind:'column';column:string}
export type FormatProperty='horizontal'|'vertical'|'font'|'color'|'fill'|'weight'
function formatKey(owner:string,tab:string,property:FormatProperty,column:string){
  return JSON.stringify([owner,JSON.stringify(['sheet-format',tab,property,column])])
}
const sheetOwner='@sheet-format'
export function columnAlignment(doc:Y.Doc,tab:string,column:string,fallback:HorizontalAlign):HorizontalAlign{
  return doc.getMap<HorizontalAlign>('sheetCells').get(formatKey(sheetOwner,tab,'horizontal',column))||fallback
}
export function cellFormat(doc:Y.Doc,tab:string,row:string,column:string,property:FormatProperty,fallback=''){
  const cells=doc.getMap<string>('sheetCells')
  return cells.get(formatKey(row,tab,property,column))||cells.get(formatKey(row,tab,property,''))||cells.get(formatKey(sheetOwner,tab,property,column))||fallback
}
export function cellAlignment(doc:Y.Doc,tab:string,row:string,column:string,axis:'horizontal',fallback:HorizontalAlign):HorizontalAlign
export function cellAlignment(doc:Y.Doc,tab:string,row:string,column:string,axis:'vertical',fallback:VerticalAlign):VerticalAlign
export function cellAlignment(doc:Y.Doc,tab:string,row:string,column:string,axis:'horizontal'|'vertical',fallback:HorizontalAlign|VerticalAlign){
  return cellFormat(doc,tab,row,column,axis,fallback)
}
export function formatSelection(doc:Y.Doc,tab:string,target:GridSelection,property:FormatProperty,value:string,rowKeys:string[],columns:string[]){
  const cells=doc.getMap<string>('sheetCells')
  function write(key:string,next:string|undefined){
    if(cells.get(key)===next)return
    if(next)cells.set(key,next)
    else cells.delete(key)
  }
  doc.transact(()=>{
    if(target.kind==='cell'){
      write(formatKey(target.row,tab,property,target.column),value)
    }else if(target.kind==='range'){
      for(const row of target.rows)for(const col of target.columns)write(formatKey(row,tab,property,col),value)
    }else if(target.kind==='rows'){
      for(const row of target.rows){
        write(formatKey(row,tab,property,''),value)
        for(const col of columns)write(formatKey(row,tab,property,col),undefined)
      }
    }else{
      write(formatKey(sheetOwner,tab,property,target.column),value)
      for(const row of rowKeys){
        const rowDefault=cells.get(formatKey(row,tab,property,''))
        write(formatKey(row,tab,property,target.column),rowDefault&&rowDefault!==value?value:undefined)
      }
    }
  },editorOrigin)
}
export function rangeBetween(start:GridPoint,end:GridPoint,rows:string[],columns:string[]){
  function between(keys:string[],first:string,last:string){
    const a=keys.indexOf(first),b=keys.indexOf(last)
    return a<0||b<0?[]:keys.slice(Math.min(a,b),Math.max(a,b)+1)
  }
  return {kind:'range' as const,rows:between(rows,start.row,end.row),columns:between(columns,start.column,end.column)}
}

// Store positions alongside the owner's other cells so rename, undo and sync work
// through the same project transaction. Independent inserts write separate keys.
const orderKey=(key:string,tab:string)=>JSON.stringify([key,JSON.stringify(['sheet-order',tab])])
export function sheetRowOrder(doc:Y.Doc,tab:string,defaults:string[]){
  const cells=doc.getMap<string>('sheetCells')
  const positions=new Map(defaults.map(key=>[key,cells.get(orderKey(key,tab))]))
  return [...defaults].sort((a,b)=>{
    const x=positions.get(a),y=positions.get(b)
    if(x===undefined&&y===undefined)return 0
    if(x===undefined)return 1
    if(y===undefined)return -1
    return Number(x)-Number(y)||a.localeCompare(b)
  })
}
export function saveSheetOrder(doc:Y.Doc,tab:string,keys:string[]){
  const cells=doc.getMap<string>('sheetCells')
  keys.forEach((key,index)=>{const value=String((index+1)*1024),id=orderKey(key,tab);if(cells.get(id)!==value)cells.set(id,value)})
}
export function insertSheetRows(doc:Y.Doc,tab:string,existing:string[],added:string[],before:string){
  const cells=doc.getMap<string>('sheetCells'),keys=[...new Set(added)].filter(key=>!existing.includes(key))
  if(!keys.length)return
  const pos=(key:string)=>Number(cells.get(orderKey(key,tab)))
  let last=0
  for(const key of existing){
    const value=pos(key)
    if(Number.isFinite(value)){last=value;continue}
    last+=1024;cells.set(orderKey(key,tab),String(last))
  }
  const index=before&&existing.includes(before)?existing.indexOf(before):existing.length
  const left=index?pos(existing[index-1]):index<existing.length?pos(existing[index])-1024:0
  const right=index<existing.length?pos(existing[index]):left+1024*(keys.length+1)
  const step=(right-left)/(keys.length+1)
  if(!Number.isFinite(step)||step<=0||left+step===left||right-step===right){
    saveSheetOrder(doc,tab,[...existing.slice(0,index),...keys,...existing.slice(index)]);return
  }
  keys.forEach((key,n)=>cells.set(orderKey(key,tab),String(left+step*(n+1))))
}
