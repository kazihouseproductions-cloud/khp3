import {currentVersion} from '../project/types'
import {shotCode} from '../project/workflow'
import {renderShot,spans} from './Animatic'
import {lower} from '../timeline/connections'
const q=parent.qStudio
const primary=p=>p.clips.filter(c=>c.layerId==='parent'&&!c.spacer).sort((a,b)=>a.start-b.start)
const source=c=>c.storyId||c.versions.find(v=>/^Storyboard-.*\.webm$/.test(v.filename))?.filename.slice(11,-5)||c.id
const id=()=>crypto.randomUUID()
const fields=s=>({Description:s.description||'',Action:s.action||'',Dialogue:s.dialogue||'',Location:s.location||'',Camera:s.cameraNotes||'',CameraCodes:(s.camera||'').split('|').map(t=>t.trim()).join('|')})
async function still(v,offset){
 if(!v)return ''
 const video=document.createElement('video')
 try{
  video.muted=true;video.preload='auto'
  await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Timeout')),6000)
   video.onerror=()=>{clearTimeout(timeout);reject(Error('Video unavailable'))}
   video.onloadeddata=()=>{if(!offset){clearTimeout(timeout);resolve(true)}else video.currentTime=offset}
   video.onseeked=()=>{clearTimeout(timeout);resolve(true)}
   video.src=v.mediaId
  })
  const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720
  const scale=Math.min(1280/video.videoWidth,720/video.videoHeight),w=scale*video.videoWidth,h=scale*video.videoHeight
  canvas.getContext('2d').drawImage(video,(1280-w)/2,(720-h)/2,w,h)
  return await q.upload(await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.92)))
 }catch{return v.thumbnail?.startsWith('/media/')?v.thumbnail:''}
 finally{video.removeAttribute('src');video.load()}
}
export async function fromEdit(p,report){
 const board=q.story(),before=JSON.stringify(board),map=new Map(board.shots.map(s=>[s.id,s])),order=[]
 for(const c of primary(p)){
  if(c.storyDetached)continue
  const code=shotCode(c.name)
  const match=!c.storyId&&!map.has(source(c))&&code.shot&&board.shots.find(s=>String(s.scene)===code.scene&&String(s.shotCode)===code.shot&&!order.includes(s.id)&&!primary(p).some(other=>source(other)===s.id))
  const key=match?.id||(!order.includes(source(c))?source(c):c.id)
  if(order.includes(key))continue
  order.push(key)
  const meta=p.shotDetails?.[c.id]||p.shots?.[c.name]||{}
  let s=map.get(key);if(match)match.editClip=c.id
  if(!s){
   report('Capturing shot '+order.length)
   const image=await still(currentVersion(c),c.offset)
   const scene=code.shot?code.scene:'1'
   s={id:key,scene,sceneId:q.script()?.rows?.filter(r=>r.type==='Scene Heading')[Number(scene)-1]?.id||'',shotCode:code.shot||String(order.length),name:c.name,panels:[{id:id(),duration:c.length,image}],tags:[],characters:[],imported:true}
   board.shots.push(s);map.set(key,s)
  }
  if(!c.storyName||c.storyName!==c.name){
   if(code.shot){s.scene=code.scene;s.shotCode=code.shot;s.name=c.name}
  }
  if(!c.storyId&&meta.tags59){s.tags=meta.tags59;s.characters=meta.people59||[]}
  if(!c.storyId&&meta.map59)Object.assign(s,meta.map59)
  if(!c.storyId&&meta.motion59)Object.assign(s.panels[0],meta.motion59)
  for(const [a,b] of Object.entries({Description:'description',CameraCodes:'camera',Camera:'cameraNotes',Action:'action',Dialogue:'dialogue',Location:'location'})){
   if(meta[a]!=null&&meta[a]!==c.storyMeta?.[a])s[b]=a==='CameraCodes'?meta[a].split('|').join(' | '):meta[a]
  }
  if(c.storyLength!=null&&Math.abs(c.length-c.storyLength)>.0001&&s.panels.length&&Math.abs(s.panels.reduce((a,p)=>a+p.duration,0)-c.storyLength)<.001){
   if(c.length>c.storyLength)s.panels.at(-1).duration+=c.length-c.storyLength
   else for(const panel of s.panels)panel.duration*=c.length/c.storyLength
  }
 }
 if(p.boardOrder&&p.boardSequence===p.activeSequenceId){
   const old=new Set(p.boardOrder.split('/')),dropped=board.shots.filter(s=>old.has(s.id)&&!order.includes(s.id))
   if(dropped.length){board.removed=[...(board.removed||[]),...dropped];board.shots=board.shots.filter(s=>!dropped.includes(s))}
 }
 if(p.boardOrder&&p.boardOrder!==order.join('/')&&order.length===board.shots.length)board.shots=order.map(k=>map.get(k))
 if(p.sounds39&&JSON.stringify(p.sounds39)!==p.soundStamp39)board.sounds39=p.sounds39
 if(before!==JSON.stringify(board)){
  if(JSON.stringify(q.story())!==before)throw Error('Storyboard changed while capturing frames. Please try again.')
  await q.saveStory(board)
 }
}
export async function toEdit(ws,report){
 const board=q.story(),p=ws.latest.current.project
 if(!board.shots.length&&!p.boardOrder)return
 const known=new Map(),updates=[],fps=board.fps||24
 for(const c of primary(p))known.set(known.has(source(c))?c.id:source(c),c)
 for(const [index,s] of board.shots.entries()){
  const c=known.get(s.id)||known.get(s.editClip),active=c&&currentVersion(c)
  const signature=JSON.stringify([fps,board.width,s.panels.map(t=>[t.id,t.duration,t.image,t.cameraA,t.cameraB,t.speed])])
  let version
  if((!c||active?.boardRender)&&c?.storyHash!==signature){
   const rows=spans([s]),length=rows.at(-1)?.end
   if(!length)continue
   const file=await renderShot(rows,0,length,'Storyboard-'+s.id,n=>report('Preparing shot '+(index+1)+' of '+board.shots.length+' · '+n+'%'),new AbortController().signal)
   version={id:id(),fileBytes:file.size,boardRender:true,filename:file.name,mediaId:await q.upload(file),duration:length,frameRate:fps,stage:'Animatics',thumbnail:s.panels[0].image||'',author:q.actor,authorId:q.actor,created:Date.now(),reviewStatus:'pending'}
  }
  const name=s.scene+'_'+(s.shotCode||index+1)
  const meta=fields(s)
  updates.push({s,c,version,signature,name,meta})
 }
 const order=updates.map(u=>u.s.id).join('/')
 if(JSON.stringify(q.story())!==JSON.stringify(board))throw Error("Storyboard changed during rendering. Reopen to sync the latest artwork.")
 if(JSON.stringify(board.sounds39||[])===JSON.stringify(p.sounds39||[])&&p.boardOrder===order&&updates.every(u=>u.c&&!u.version&&u.c.storyName===u.name&&JSON.stringify(u.c.storyMeta)===JSON.stringify(u.meta)))return
 if(p.layers.find(l=>l.id==='parent')?.locked)throw Error('Unlock Timeline 1 to sync the storyboard.')
 if(ws.latest.current.project!==p&&JSON.stringify(ws.latest.current.project.clips)!==JSON.stringify(p.clips))throw Error('Timeline changed during sync. Try again.')
 const ok=ws.edit('Storyboard','Sync storyboard shots',draft=>{
  for(const c of primary(draft)){
   if(c.storyId&&!updates.some(u=>u.c?.id===c.id)){
    if(c.versions.every(v=>v.boardRender)&&!draft.feedback.some(f=>f.clipId===c.id)&&!draft.clips.some(v=>v.parentId===c.id||v.layerId!=="parent"&&lower(draft,v)?.id===c.id))draft.clips=draft.clips.filter(v=>v!==c)
    else c.storyDetached=true
   }
  }
  const clips=updates.map(({s,c,version,signature,name,meta})=>{
   let clip=draft.clips.find(v=>v.id===c?.id)
   if(!clip){clip={id:id(),start:0,layerId:'parent',parentId:null,offset:0,versions:[],editor:q.actor,edited:Date.now()};draft.clips.push(clip)}
   if(version){
    clip.versions.push(version);clip.active=version.id;clip.length=version.duration;clip.offset=0;clip.speed=1;clip.storyHash=signature
   }
   if(!c||c.storyName&&c.name===c.storyName||shotCode(clip.name||'').shot)clip.name=name
   Object.assign(clip,{storyDetached:false,storyId:s.id,storyMeta:meta,storyName:clip.name,storyLength:clip.length})
   draft.shotDetails??={};draft.shotDetails[clip.id]={...draft.shotDetails[clip.id],...meta}
   return clip
  })
  const ids=new Set(clips.map(c=>c.id)),rest=draft.clips.filter(c=>c.layerId==='parent'&&!ids.has(c.id)).sort((a,b)=>a.start-b.start)
  for(const c of rest)clips.splice(primaryWithGaps(p,c.id),0,c)
  let at=0;for(const c of clips){c.start=at;at+=c.length}
  draft.sounds39=board.sounds39||[];draft.soundStamp39=JSON.stringify(draft.sounds39)
  draft.boardOrder=order;draft.boardSequence=draft.activeSequenceId
 },true)
 if(!ok)throw Error('Unable to sync. Check timeline permissions.')
}
function primaryWithGaps(p,key){return p.clips.filter(c=>c.layerId==='parent').sort((a,b)=>a.start-b.start).findIndex(c=>c.id===key)}
