import './app/globals.css'
import {boardImageOwner,placeCard,projectPlacements} from './app/projectBoard'
import {createProductionLocation} from './app/propLocations'
import {createRoot} from 'react-dom/client'
import Studio from './app/Studio'
import {visualInventory,imagesFor,storeImage,sceneKey} from './app/visualAssets'
import {sceneArt} from './app/sceneCover'
import {cellValue,setCell,assetStage,setAssetStage} from './app/sheetData'
import {itemDescription} from './app/itemDescription'
import {assetsOf} from './app/assets'
import {catalog} from './app/catalog'
import {getRows} from './app/model'
import {b64,unb64} from './app/sync'
import {emptyDoc} from './app/seed'
import * as Y from 'yjs'
const q=parent.qStudio
const data=q.data
const doc=data?.update?new Y.Doc():emptyDoc(q.title)
if(data?.update)Y.applyUpdate(doc,unb64(data.update))
window.boardDoc=doc
window.boardOpen=(d)=>{
 let timer
 const categories=d.getMap('breakdownCategories'),initialSize=categories.size
 for(const name of q.departments)if(!/^locations?$/i.test(name.trim())&&!['Cast','Props','Locations','Overall','Scenes'].includes(name)&&!categories.has(name.toUpperCase()))categories.set(name.toUpperCase(),name)
 q.merge46=(k,v)=>{if(v.created49)createProductionLocation(d,v.created49);const map=d.getMap('plans42');map.set(k,{...map.get(k),...v})}
 q.scenePictures=id=>sceneArt(d,id)
 q.insertBoardCard=async(file,source)=>{
  if(q.view||!q.portalMood)throw Error('Edit access required.')
  const n=projectPlacements(d).size
  const point={x:64+(n%3)*305,y:64+Math.floor(n/3)*245}
  d.transact(()=>{
   const link=file?{key:boardImageOwner,imageId:storeImage(d,boardImageOwner,file.url,file.name,'Concept')}:undefined
   const id=placeCard(d,point,link,source?.title||'',260)
   if(source?.target)projectPlacements(d).get(id)?.set('portalSource',source.target)
  })
  await q.flush()
 }
 q.insertSceneArt=async(f,scene)=>{
   if(q.view||!getRows(d).some(r=>r.type==='Scene Heading'&&r.id===scene))throw Error("Select a scene first.")
   const key=sceneKey(scene)
   if(imagesFor(d,key).some(i=>i.src===f.url))throw Error("Already in this scene.")
   storeImage(d,key,f.url,f.name,"Concept")
   await q.flush()
   return scene
 }
 const media=d.getMap('deskMedia'),pending=new Set()
 function gallery(key){
 const result=[]
 for(const image of imagesFor(d,key)){
 const url=image.src.startsWith('/media/')?image.src:media.get(image.id)
 if(url)result.push({url,type:'image/'+(image.src.match(/^data:image\/(\w+)/)?.[1]||'jpeg'),name:image.name})
 else if(!pending.has(image.id)&&image.src.startsWith('data:image/')){
 pending.add(image.id)
 fetch(image.src).then(r=>r.blob()).then(q.upload).then(value=>media.set(image.id,value)).catch(()=>pending.delete(image.id))
 }
 }
 return result
 }
 q.refresh=()=>!q.view&&d.transact(()=>{
 for(const a of visualInventory(d).items.values()){
 const linked=(q.resources42||[]).filter(f=>f.tags50?.includes(a.key))
 if(linked.length){
 const seen=d.getMap('directoryImports50')
 for(const f of linked){const token=JSON.stringify([a.key,f.url]);if(seen.has(token))continue
 if(!gallery(a.key).some(row=>row.url===f.url))storeImage(d,a.key,f.url,f.name,'Concept')
 seen.set(token,true)}
 }
 const t=q.task(a.key)
 if(!t)continue
 const prev=q.data?.items?.find(i=>i.assetKey===a.key)
 for(const [col,k] of [['Assigned to','owner'],['Start date','start'],['Due date','due']]){
 const now=cellValue(d,a.key,col)||''
 if(now===(prev?.[k]||'')&&now!==(t[k]||''))setCell(d,a.key,col,t[k]||'')
 }
 const stage=assetStage(d,a.key)
 const completion=d.getMap('itemCompletion')
 const synced=d.getMap('deskCompleted')
 if(t.status==='Complete'&&!synced.has(a.key)){
 synced.set(a.key,{stage,completion:completion.get(a.key)??null})
 completion.set(a.key,true)
 }
 if(t.status!=='Complete'&&synced.has(a.key)){
 const before=synced.get(a.key)
 if(before.completion===null)completion.delete(a.key);else completion.set(a.key,before.completion)
 if(stage==='Complete')setAssetStage(d,a.key,before.stage||'')
 synced.delete(a.key)
 }

 if(stage===(prev?.stage||'')&&t.status==='Complete'&&stage!=='Complete')setAssetStage(d,a.key,'Complete')
 if(stage===(prev?.stage||'')&&t.status!=='Complete'&&stage!=='Complete'&&t.stage&&t.stage!==stage)setAssetStage(d,a.key,t.stage)

 const known=new Set(gallery(a.key).map(f=>f.url)),imports=d.getMap('deskPictureImports')
 for(const f of t.pictures){
   const token=JSON.stringify([a.key,t.id,f.url])
   if(imports.has(token))continue
   if(!known.has(f.url))storeImage(d,a.key,f.url,f.name||'Concept art','Concept')
   // A later removal from the gallery leaves the task history intact.
   imports.set(token,true)
 }
 }
 })

 let dirty=false
 const publish=()=>{
 if(q.view)return
 clearTimeout(timer)
 dirty=false
 const rows=getRows(d),items=new Map()
 const put=(category,name,anchor='',id=category+'/'+name.trim().toUpperCase(),extra={})=>{
 if(name.trim()&&!items.has(id))items.set(id,{id,name,category,anchor,...extra})}
 for(const kind of ['Character','Location'])for(const e of catalog(d,kind))put(kind==='Character'?'Cast':'Locations',e.name,e.uses[0]?.get('id'))
 for(const p of assetsOf(d).props.values())put('Props',p.name,[...p.scenes.keys()][0],undefined,{anchors:[...p.scenes.keys()]})
 for(const t of d.getArray('breakdownTags'))put(String(t.get('category')),String(t.get('name')),t.get('sceneId'))
 for(const asset of visualInventory(d).items.values()){
  const category=asset.category==='Character'?'Cast':asset.category==='Location'?'Locations':asset.category
  const existing=items.get(category+'/'+asset.name.trim().toUpperCase())
  const image=imagesFor(d,asset.key)[0]
  const fields={level:d.getMap('levels59').get(asset.key),plan42:d.getMap('plans42').get(asset.key),assetKey:asset.key,pictures:gallery(asset.key),stage:assetStage(d,asset.key),start:cellValue(d,asset.key,'Start date'),anchors:[...asset.scenes],description:itemDescription(d,asset.key),owner:cellValue(d,asset.key,'Assigned to')||image?.assignedTo,due:cellValue(d,asset.key,'Due date')||image?.dueDate}
  if(existing)Object.assign(existing,fields)
  else put(category,asset.name,fields.anchors[0],asset.key,fields)
 }
 for(const row of rows)if(row.type==='Scene Heading')put('Scenes',row.text,row.id,'scene/'+row.id)
 for(const t of d.getMap('conversationTasks').values())if(t?.title)put('Notes',t.title,'','note/'+t.id,{owner:t.assignee?.name,due:t.dueDate})
 const boardPreviews=[]
 gallery(JSON.stringify(['Scene','@project-mood-board']))
 const placements=projectPlacements(d)
 for(const [id,entry] of placements){
  const folder=String(entry.get('folder')||'')
  const key=String(entry.get('key')||'')
  const imageId=entry.get('imageId')
  if(imageId&&key&&!media.has(imageId))gallery(key)
  const image=media.get(imageId)||d.getMap('referenceGallery').get(imageId)?.get('src')
  // A card can be nested several folders below a custom tab.
  let root=folder
  const seen=new Set<string>()
  while(root&&placements.has(root)&&!seen.has(root)){
    seen.add(root)
    root=String(placements.get(root)?.get('folder')||'')
  }
  const board=root.startsWith('desk/')?root.slice(5):root.includes('Departments')?'Departments':root.startsWith('board-overview:')?'Scenes':'main'
  const generated=entry.get("generated")
  boardPreviews.push({board,folder,id,key,...(generated?{generated}:{}),...(entry.get('portalSource')?{portalSource:entry.get('portalSource')}:{}),image:typeof image==='string'&&image.startsWith('/media/')?image:undefined,label:String(entry.get('text')||entry.get('fallback')||entry.get('kind')).slice(0,120),x:entry.get('x'),y:entry.get('y')})
  if(q.portalMood){
    const photo=d.getMap('referenceGallery').get(imageId)
    const name=[entry.get('text'),photo?.get('name'),entry.get('fallback'),entry.get('kind')].map(v=>String(v||'').trim()).find(Boolean)||'Mood board'
    const pictures=typeof image==='string'&&image.startsWith('/media/')?[{url:image,type:'image/jpeg',name}]:[]
    put('Mood board',name.replace(/\s+/g,' ').slice(0,120),'','boardCard/'+id,{
      card:id,board,folder,imageId,pictures,description:String(entry.get('description')||photo?.get('captionText')||''),
      boardMode:board==='Departments'||board==='Scenes'?board:'Freeform',
    })
  }
 }
 if(q.writerDocument)for(const item of items.values())Object.assign(item,{writerDocument:q.writerDocument,portalBoard:q.writerDocument,...(q.portalMood?{moodboard:true}:{})})
 q.inventory=[...items.values()]
 const scriptTags=[...visualInventory(d).byBlock].flatMap(([blockId,hits])=>hits.map(({key,start,end})=>({blockId,key,start,end})))
 q.save({global46:d.getMap("plans42").get("global46"),connected:true,inventory:true,rows,boardPreviews,boardTabs:Object.fromEntries(d.getMap('boardTabs')),scriptTags,items:[...items.values()],update:b64(Y.encodeStateAsUpdate(d))}).catch(()=>{/* Qboard keeps the export warning visible. */})
 }
 const update=()=>{if(q.view)return;dirty=true;clearTimeout(timer);timer=setTimeout(publish,500)}
 q.flush=async()=>{if(dirty)publish();await q.waitForDocument()}
 const warn=(e)=>{if(dirty){e.preventDefault();e.returnValue=''}}
 window.addEventListener("beforeunload",warn)
 d.on('update',update)
 q.collect=publish
 q.inventory=data?.items||[];q.refresh()
 // Import a project board in memory. Persist it only on a real edit.
 if(!q.portalMood&&(!data||d!==doc||!data.items||!data.inventory||!data.connected||categories.size!==initialSize))update()
 return ()=>{window.removeEventListener('beforeunload',warn);clearTimeout(timer);d.off('update',update)}
}
createRoot(document.getElementById('editor')).render(<Studio/>)
document.addEventListener('pointerdown',e=>{
 for(const el of document.querySelectorAll('details.stage-setup[open],details.sheet-settings[open],details.scene-name-settings[open],details.sheet-column-format[open]'))if(!el.contains(e.target))el.open=false
},true)

if(new URLSearchParams(parent.location.search).has('mini50')){
 const style=document.createElement('style')
 style.textContent='body:has(.project-mood-board) #editor *:has(.project-mood-board){transform:none!important;overflow:visible!important;contain:none!important}body:has(.project-mood-board) #editor :is(header,aside,nav):not(.project-mood-board *, :has(.project-mood-board)){display:none!important}.project-mood-board{position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;min-width:0!important;min-height:0!important;z-index:100!important}'
 document.head.append(style)
}
