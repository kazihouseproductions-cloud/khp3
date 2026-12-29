import * as Y from 'yjs'
import {api,APIError,b64,unb64} from './sync'
import {deviceFiles,loadDeviceFile,saveDeviceFile} from './device'
import {sampleDoc} from './seed'
import {assignPerformer} from './itemClassification'
import {activeDepartments} from './departments'
import {visualInventory} from './visualAssets'
import type {EpisodePerson,ReportEpisode} from './seriesData'

export type SeriesContext={doc:Y.Doc;projectId:string;title:string;me:EpisodePerson;readOnly:boolean}
export type EpisodeEntry={id:string;title:string;source:'Cloud'|'Device'|'Sample';role:string}
type CloudPage={updates:{seq:number;update:string}[];cursor:number;more:boolean;role:string;title:string;me:{email:string}}
export const episodeSource=(id:string):EpisodeEntry['source']=>id==='sample'?'Sample':id.startsWith('device-')?'Device':'Cloud'
const emailOf=(me:EpisodePerson)=>me?.email?.trim().toLowerCase()||''
const cursors=new WeakMap<Y.Doc,number>()
const canWrite=(role:string)=>role==='editor'||role==='owner'
const titleOf=(doc:Y.Doc)=>String(doc.getMap('meta').get('title')||'Untitled screenplay')
export async function availableScripts(context:SeriesContext){
  const email=emailOf(context.me),issues:string[]=[]
  const [device,cloud]=await Promise.allSettled([deviceFiles(),email?api<{me:{email:string};docs:{id:string;title:string;role:string}[]}>('list',{expectedEmail:email}):Promise.resolve(null)])
  const byId=new Map<string,EpisodeEntry>()
  if(device.status==='fulfilled')for(const row of device.value)byId.set(row.id,{...row,source:'Device'})
  else issues.push('Device scripts could not be listed.')
  if(cloud.status==='fulfilled'&&cloud.value&&cloud.value.me.email.trim().toLowerCase()===email){
    for(const row of cloud.value.docs)byId.set(row.id,{...row,source:'Cloud'})
  }else if(email)issues.push('Cloud scripts could not be listed.')
  const id=context.projectId||'sample'
  byId.set(id,{id,title:context.title||titleOf(context.doc),source:episodeSource(id),role:context.readOnly?'viewer':'editor'})
  return {entries:[...byId.values()].sort((a,b)=>a.title.localeCompare(b.title)||a.id.localeCompare(b.id)),issues}
}
async function cloudPage(id:string,after:number,email:string){
  if(!email)throw Error('Sign in to read this episode.')
  const page=await api<CloudPage>('open',{id,after,expectedEmail:email})
  if(page.me.email.trim().toLowerCase()!==email||!['owner','editor','viewer'].includes(page.role))throw Error('Episode access changed.')
  return page
}
export async function readEpisode(context:SeriesContext,id:string,number:number,checkCurrent=false,previous?:ReportEpisode):Promise<ReportEpisode>{
  const current=id===(context.projectId||'sample'),source=episodeSource(id),email=emailOf(context.me)
  if(current){
    const page=checkCurrent&&source==='Cloud'?await cloudPage(id,Number.MAX_SAFE_INTEGER,email):null
    return {id,number,doc:context.doc,title:page?.title||context.title||titleOf(context.doc),readOnly:context.readOnly||!!page&&!canWrite(page.role)}
  }
  if(source==='Device'||source==='Sample'){
    const doc=source==='Sample'?sampleDoc():await loadDeviceFile(id)
    return {id,number,doc,title:titleOf(doc),readOnly:source==='Sample'}
  }
  const reuse=previous?.id===id&&!previous.doc.isDestroyed&&cursors.has(previous.doc)
  const doc=reuse?previous!.doc:new Y.Doc(),updates:Uint8Array[]=[]
  try{
    let after=cursors.get(doc)||0
    for(;;){
      const page=await cloudPage(id,after,email)
      for(const row of page.updates)updates.push(unb64(row.update))
      if(!page.more){
        if(doc.isDestroyed)throw Error('Episode closed.')
        if(updates.length)doc.transact(()=>{for(const bytes of updates)Y.applyUpdate(doc,bytes)})
        cursors.set(doc,page.cursor)
        return {id,number,doc,title:page.title||titleOf(doc),readOnly:!canWrite(page.role)}
      }
      if(!Number.isSafeInteger(page.cursor)||page.cursor<=after)throw Error('Invalid episode cursor.')
      after=page.cursor
    }
  }catch(e){if(!reuse)doc.destroy();throw e}
}
export async function readSeries(context:SeriesContext,ids:string[],checkCurrent=false,previous?:Map<string,ReportEpisode>){
  const result:(ReportEpisode|null)[]=new Array(ids.length).fill(null),failed:boolean[]=[],issues:string[]=[]
  let next=0
  async function worker(){
    while(next<ids.length){
      const index=next++
      try{result[index]=await readEpisode(context,ids[index],index+1,checkCurrent,previous?.get(ids[index]))}
      catch{failed[index]=true}
    }
  }
  await Promise.all(Array.from({length:Math.min(3,ids.length)},worker))
  for(let i=0;i<ids.length;i++)if(failed[i])issues.push('Episode '+(i+1)+' is unavailable.')
  const episodes=result.filter((episode):episode is ReportEpisode=>!!episode)
  let released=false
  return {episodes,issues,release:()=>{if(released)return;released=true;for(const e of episodes)if(e.doc!==context.doc&&e.doc!==previous?.get(e.id)?.doc)e.doc.destroy()}}
}
export async function saveEpisodePerformer(context:SeriesContext,episodeId:string,character:string,name:string){
  // Re-open before each write. Only the casting change is sent to its original script.
  const episode=await readEpisode(context,episodeId,1,true),{doc}=episode
  try{
    if(episode.readOnly)throw Error('You have view-only access to this episode.')
    if(!activeDepartments(doc).includes('Actors'))throw Error('Add Actors in this episode’s Departments to assign voice actors.')
    if(visualInventory(doc).items.get(character)?.category!=='Cast')throw Error('This character is no longer in the episode.')
    const updates:Uint8Array[]=[],changed=(bytes:Uint8Array)=>updates.push(bytes)
    doc.on('update',changed)
    try{
      const key=assignPerformer(doc,character,name)
      if(name.trim()&&!key)throw Error('Enter an actor name of up to 120 characters.')
    }finally{doc.off('update',changed)}
    if(!updates.length||doc===context.doc)return
    const update=Y.mergeUpdates(updates)
    if(episodeSource(episodeId)==='Device'){
      await saveDeviceFile(episodeId,update,episode.title,true)
      if(typeof BroadcastChannel==='function'){const channel=new BroadcastChannel('cutroom:'+episodeId);channel.postMessage(update);channel.close()}
    }else{
      const request={id:episodeId,expectedEmail:emailOf(context.me),clientId:crypto.randomUUID(),nonce:crypto.randomUUID(),update:b64(update)}
      try{await api('push',request)}catch(e){if(e instanceof APIError&&e.status<500)throw e;await api('push',request)}
    }
  }finally{if(doc!==context.doc)doc.destroy()}
}
