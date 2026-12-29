import type * as Y from 'yjs'
import {normalizedName} from './catalog'
import {editorOrigin} from './model'

const defaults:Record<string,string>={CAST:'#8057ad',PROPS:'#ba7b2e',LOCATIONS:'#477fa9',ART:'#a85172',WARDROBE:'#a55692',SETS:'#368771','SET DRESSING':'#93835d','@VIEW/DREAM':'#9b876b'}
export const departmentPalette=['#8057ad','#ba7b2e','#477fa9','#a85172','#368771','#808e54','#558f9b','#b67460','#777da5','#91765b']
const valid=(v:unknown):v is string=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)
export function departmentColor(doc:Y.Doc,category:string){
  const key=normalizedName(category),stored=doc.getMap<string>('departmentColors').get(key)
  if(valid(stored))return stored
  if(Object.prototype.hasOwnProperty.call(defaults,key))return defaults[key]
  let hash=0;for(const char of key)hash=(Math.imul(hash,31)+char.codePointAt(0)!)>>>0
  return departmentPalette[hash%departmentPalette.length]
}
export function setDepartmentColor(doc:Y.Doc,category:string,color:string|null){
  const key=normalizedName(category);if(!key||color!==null&&!valid(color))return
  const colors=doc.getMap<string>('departmentColors')
  doc.transact(()=>{if(color===null)colors.delete(key);else colors.set(key,color.toLowerCase())},editorOrigin)
}
