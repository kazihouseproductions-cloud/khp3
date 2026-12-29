import {useCallback,useSyncExternalStore} from 'react'
import type * as Y from 'yjs'
type View={mode:string;src:string;zoom:number;grid:boolean}
const defaults:View={mode:'Summary',src:'auto',zoom:100,grid:false}
const views=new WeakMap<Y.Doc,{value:View;listeners:Set<()=>void>}>()
function entry(doc:Y.Doc){let e=views.get(doc);if(!e){e={value:defaults,listeners:new Set()};views.set(doc,e)}return e}
export function useStoryView(doc:Y.Doc){
 const e=entry(doc),subscribe=useCallback((run:()=>void)=>{e.listeners.add(run);return()=>{e.listeners.delete(run)}},[e])
 const view=useSyncExternalStore(subscribe,()=>e.value,()=>defaults)
 return [view,(update:Partial<View>)=>{e.value={...e.value,...update};for(const run of e.listeners)run()}] as const
}
