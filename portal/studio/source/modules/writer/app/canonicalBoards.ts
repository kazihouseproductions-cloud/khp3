import * as Y from 'yjs'
import {boardSlots,boardPictureHeight,type BoardBox} from './boardArrangement'
import {isOverviewRoot,departmentCanvasId,projectPlacements,placements,type BoardPlacement} from './projectBoard'
import {activeDepartments,departmentName} from './departments'
import {sceneCardHeading} from './scenePresentation'
import {screenplayLayout} from './sceneLayout'
import {sceneCover} from './sceneCover'
import {sceneKey,visualInventory,imageOrigin} from './visualAssets'

export type CanonicalMode='Scenes'|'Departments'
export type CanonicalFolder={category:string;scene:string}
export const overviewRoot=(mode:CanonicalMode,category='',scene='')=>'board-overview:'+JSON.stringify([mode,category,scene])
const sourcesRoot='board-overview:sources'
export function canonicalDepartment(id:string):CanonicalFolder|undefined{
  if(!id.startsWith('board-department:'))return
  try{
    const [parent,category,scene='']=JSON.parse(id.slice('board-department:'.length))
    if(parent===''&&typeof category==='string'&&typeof scene==='string')return {category,scene}
  }catch{}
}
const defaults={text:'',imageId:'',key:'',width:235,sourceScene:'',department:'',fallback:'',seed:'',x:20,y:20}
export function overviewProjection(doc:Y.Doc,mode:CanonicalMode,category:string,scene:string,root=overviewRoot(mode,category,scene)){
  const all=placements(doc),saved=projectPlacements(doc),seen=doc.getMap<boolean>('boardOverviewSources'),rows:BoardPlacement[]=[],adopt:string[]=[]
  const spans=screenplayLayout(doc).scenes,inventory=visualInventory(doc),rootCard=all.find(c=>c.id===root),settings=saved.get(root)?.get('overviewArrangement')
  const layout=settings==='row'?'row':'grid',columns=Number(saved.get(root)?.get('overviewColumns'))||3
  const sceneFolder=root.startsWith('board-scene:'),sceneSpan=spans.find(s=>s.id===scene)
  function ensureSources(){
    if(!saved.has(sourcesRoot)&&!rows.some(c=>c.id===sourcesRoot))rows.push({...defaults,id:sourcesRoot,kind:'folder',folder:'',text:'Linked boards'})
    return sourcesRoot
  }
  if(!rootCard)rows.push({...defaults,id:root,kind:'folder',folder:sceneFolder?ensureSources():'',sourceScene:sceneFolder?scene:'',scopeScene:scene,
    text:sceneFolder?'':mode,fallback:sceneFolder&&sceneSpan?sceneCardHeading(sceneSpan.heading).title:mode})
  const existing=all.filter(c=>c.folder===root),occupied:BoardBox[]=existing.map(c=>({...c,height:c.height||(c.kind==='asset'?255:160)}))
  const slot=boardSlots(occupied,{direction:layout,columns})
  const has=(id:string)=>seen.has(JSON.stringify([root,id]))||saved.has(id)
  const track=(id:string)=>adopt.push(JSON.stringify([root,id]))
  if(mode==='Scenes'){
    for(const s of spans){
      if(scene&&s.id!==scene)continue
      const id='overview-scene:'+JSON.stringify([root,s.id])
      if(has(id))continue
      const cover=sceneCover(doc,s.id),groups=new Set((inventory.byScene.get(s.id)||[]).map(a=>a.category))
      rows.push({...defaults,id,kind:'asset',key:sceneKey(s.id),folder:root,scopeScene:s.id,width:294,fallback:s.heading,
        ...slot(294,115+(cover?Math.min(200,boardPictureHeight(cover.src,294)):0)+groups.size*31)})
      track(id)
    }
  }else{
    const departments=activeDepartments(doc).filter(c=>(!category||c===category)&&(!scene||(inventory.byScene.get(scene)||[]).some(a=>a.category===c)))
    for(const c of departments){
      const source=departmentCanvasId('mood',c,scene),id='overview-department:'+JSON.stringify([root,c])
      if(has(id))continue
      const existingSource=all.find(p=>p.id===source)
      if(!existingSource){
        rows.push({...defaults,id:source,kind:'folder',folder:ensureSources(),department:c,scopeScene:scene,fallback:departmentName(doc,c)})
      }
      if(existingSource?.folder!==root&&!existing.some(p=>p.shortcutOf===source)){
        rows.push({...defaults,id,kind:'shortcut',folder:root,shortcutOf:source,...slot(235,130)})
      }
      track(id)
    }
  }
  return {root,rows,adopt}
}
export function syncOverview(doc:Y.Doc,plan:ReturnType<typeof overviewProjection>){
  const store=projectPlacements(doc),seen=doc.getMap<boolean>('boardOverviewSources')
  if(!plan.rows.length&&!plan.adopt.length)return
  doc.transact(()=>{
    for(const c of plan.rows){
      if(store.has(c.id))continue
      const row=new Y.Map<unknown>()
      for(const [key,value] of Object.entries(c))if(key!=='id'&&key!=='text'&&value!==undefined)row.set(key,value)
      row.set('text',new Y.Text(c.text));store.set(c.id,row)
    }
    for(const key of plan.adopt)if(!seen.has(key))seen.set(key,true)
  },overviewInitialization)
}
const overviewInitialization=Symbol('Initialize board layout')
export function arrangeOverview(doc:Y.Doc,root:string,rows:BoardPlacement[],direction:'grid'|'row',columns:number,heights:Map<string,number>){
  const store=projectPlacements(doc),position=boardSlots([],{direction,columns})
  if(!store.has(root))return
  const sequence=new Map(screenplayLayout(doc).scenes.map((s,i)=>[sceneKey(s.id),i]))
  for(const [i,c] of activeDepartments(doc).entries())sequence.set(c,i)
  function rank(row:BoardPlacement){
    const source=row.shortcutOf?store.get(row.shortcutOf):store.get(row.id)
    return sequence.get(String(source?.get('key')||source?.get('department')||''))??Number.MAX_SAFE_INTEGER
  }
  doc.transact(()=>{
    store.get(root)!.set('overviewArrangement',direction);store.get(root)!.set('overviewColumns',columns)
    for(const c of [...rows].sort((a,b)=>rank(a)-rank(b)||a.y-b.y||a.x-b.x||a.id.localeCompare(b.id))){
      const row=store.get(c.id);if(!row)continue
      const at=position(c.width,heights.get(c.id)||c.height||180)
      if(row.get('x')!==at.x)row.set('x',at.x)
      if(row.get('y')!==at.y)row.set('y',at.y)
    }
  },imageOrigin)
}

export function boardDepartmentScope(id:string){
  const mood=canonicalDepartment(id)
  if(mood)return {...mood,mode:'mood' as const}
  if(!id.startsWith('board-canvas:'))return
  try{
    const [mode,category,scene]=JSON.parse(id.slice('board-canvas:'.length))
    if((mode==='dream'||mode==='mood')&&typeof category==='string'&&typeof scene==='string')return {mode,category,scene} as {mode:'dream'|'mood';category:string;scene:string}
  }catch{}
}
export function shownOverviewPlacement(doc:Y.Doc,c:BoardPlacement,all:BoardPlacement[]){
  if(isOverviewRoot(c.id))return false
  if(c.id.startsWith('overview-scene:'))return visualInventory(doc).items.has(c.key)
  const source=c.shortcutOf?all.find(row=>row.id===c.shortcutOf):c
  return !source||!isOverviewRoot(c.folder)||!source.department||activeDepartments(doc).includes(source.department)
}
