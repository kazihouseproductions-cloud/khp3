import './src/app/globals.css'
import {createRoot} from 'react-dom/client'
import Workspace from './src/editor/workspace/Workspace'
import {platform} from './src/lib/platform'
import {currentVersion,emptyProject} from './src/editor/project/types'
import {allProjectFeedback,allProjectClips,shotCode} from './src/editor/project/workflow'
import {readShotWorkflow,writeShotWorkflow,shotReviewStatus,setShotReviewStatus} from './src/editor/project/shotWorkflow'
import {follow} from './src/editor/timeline/connections'
const q=parent.qStudio
const directory=q.people.map(name=>({id:name,name,email:'',role:name===q.admin?'Admin':name===q.actor&&q.lead?'Executive':name===q.actor&&!q.view?'Executive':'Member',departments:q.teams}))
const session={actor:directory.find(p=>p.name===q.actor),directory,connections:[],threads:[],notifications:[],detachedFeedbackThreads:[],detachedProjects:[]}
platform.getSnapshot=()=>session
window.flowLoad=()=>{
 const saved=q.data?.saved
 if(saved){
 const p=saved.project
 if(p.clips.some(c=>c.layerId==='parent')&&!p.layers.some(l=>l.locked))follow(structuredClone(p),p)
 for(const c of p.clips){
 const t=q.boardStatus(c.id)
 if(t){writeShotWorkflow(p,c.id,{assigneeId:t.assigneeId});if(shotReviewStatus(p,c)!==t.status)setShotReviewStatus(p,c.id,t.status)}
 }
 }
 if(saved)for(const f of allProjectFeedback(saved.project)){const patch=q.boardStatus(f.id);if(patch)Object.assign(f,patch)}
 return saved||{revision:1,checkpoints:[],aliasSeed:crypto.randomUUID(),project:{...emptyProject(),title:q.title}}}
window.flowSave=async saved=>{
 const p=saved.project,clips=allProjectClips(p)
 const shots=clips.filter(c=>!c.spacer).map(c=>{let v=currentVersion(c);return {id:c.id,name:c.name,shotCode:shotCode(c.name).shot,owner:readShotWorkflow(p,c).assigneeId,status:shotReviewStatus(p,c),stage:v?.stage,shot:c.name,scene:shotCode(c.name).scene,speed:c.speed,start:c.start,offset:c.offset,length:c.length,version:v?.id,url:v?.mediaId,filename:v?.filename,category:'Shots'}})
 const items=allProjectFeedback(p).map(f=>{
 let c=clips.find(c=>c.id===f.clipId)
 const v=c?.versions.find(v=>v.id===f.versionId)
 return {id:f.id,replies:f.replies,level:f.difficulty,shotCode:c&&shotCode(c.name).shot,created:f.created,authorId:f.authorId,scene:c&&shotCode(c.name).scene,url:v?.mediaId,filename:v?.filename,name:f.text||f.tagLabels?.join(', ')||f.kind+' feedback',category:'Feedback',shot:c?.name,clipId:f.clipId,version:f.versionId,time:f.timelineTime??f.sourceTime,sourceTime:f.sourceTime,owner:f.assigneeId,department:f.department,status:f.status,author:f.author}
 })
 await q.save({saved,shots,items})
}

import {prepareSourceFile} from './src/editor/media/prepareSource'
async function reel59(){
 const roll=q.roll59?.()
 if(!roll||q.view)return
 const saved=structuredClone(window.flowLoad()),p=saved.project
 const fresh=roll.files.filter(f=>!p.imported59?.includes(f.id)).sort((a,b)=>a.at-b.at)
 if(!fresh.length)return
 let time=Math.max(0,...p.clips.map(c=>c.start+c.length))
 for(const f of fresh){
 document.getElementById('editor').textContent='Preparing behind the scenes · '+f.name
 let mediaId=f.url,duration,thumbnail=''
 if(f.type.startsWith('image')){
 const img=new Image();img.src=f.url;await img.decode()
 const c=document.createElement('canvas');c.width=roll.width;c.height=Math.round(roll.width*9/16)
 const ratio=(roll.fit==='Fill'?Math.max:Math.min)(c.width/img.width,c.height/img.height),w=img.width*ratio,h=img.height*ratio
 const ctx=c.getContext('2d');ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,(c.width-w)/2,(c.height-h)/2,w,h)
 const png=await new Promise(resolve=>c.toBlob(resolve))
 mediaId=await q.upload(await prepareSourceFile(new File([png],f.name+'.png',{type:'image/png'}),new AbortController().signal))
 thumbnail=f.url;duration=roll.seconds
 }else{
 const video=document.createElement('video')
 duration=await new Promise((ok,fail)=>{video.onloadedmetadata=()=>Number.isFinite(video.duration)&&video.duration>0?ok(video.duration):fail(Error('Unknown duration'));video.onerror=()=>fail(Error('Unsupported video'));video.src=f.url})
 }
 const id=crypto.randomUUID(),active=crypto.randomUUID()
 let n=p.clips.length+1;while(p.shots['1_'+n])n++
 const name='1_'+n
 p.clips.push({id,name,layerId:'parent',parentId:null,start:time,offset:0,length:duration,active,edited:f.at,editor:f.by,versions:[{id:active,filename:f.name,mediaId,duration,stage:'Not Set',author:f.by,created:f.at,thumbnail}]})
 p.shots[name]={};time+=duration;(p.imported59??=[]).push(f.id)
 }
 await window.flowSave(saved)
}

reel59().then(()=>{createRoot(document.getElementById('editor')).render(<Workspace projectId={q.documentKey} session={session} feedbackId={q.source} onFiles={q.home}/>)}).catch(e=>{document.getElementById('editor').textContent='BTS import failed. '+e.message+' · Reopen to retry.'})
