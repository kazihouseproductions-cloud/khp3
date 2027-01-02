import './src/app/globals.css'
import {createRoot} from 'react-dom/client'
import Workspace from './src/editor/workspace/Workspace'
import {platform} from './src/lib/platform'
import {emptyProject} from './src/editor/project/types'
import {flowSummary,focusFlowSource} from './flow-summary'
import {allProjectFeedback,allProjectClips} from './src/editor/project/workflow'
import {writeShotWorkflow,shotReviewStatus,setShotReviewStatus} from './src/editor/project/shotWorkflow'
import {follow} from './src/editor/timeline/connections'
const q=parent.qStudio
if(process.env.KHP_AUTH && (!q || q.frame!==window || q.family!=="flow")) throw Error("Open a Portal document.")
const directory=process.env.KHP_AUTH && q.reviewers
 ? q.reviewers.map(({id,name})=>({id,name,email:'',role:id===q.actorId&&!q.view?(q.canComplete?'Admin':'Executive'):'Member',departments:q.teams}))
 : q.people.map(name=>({id:name,name,email:'',role:name===q.admin?'Admin':name===q.actor&&q.lead?'Executive':name===q.actor&&!q.view?'Executive':'Member',departments:q.teams}))
const session={actor:directory.find(p=>process.env.KHP_AUTH && q.reviewers ? p.id===q.actorId : p.name===q.actor),directory,connections:[],threads:[],notifications:[],detachedFeedbackThreads:[],detachedProjects:[]}
platform.getSnapshot=()=>session
window.flowLoad=()=>{
 const saved=structuredClone(q.currentTimeline?.()||q.data?.saved)
 if(saved){
 const p=saved.project
 if(process.env.KHP_AUTH && q.openSource)focusFlowSource(p,q.openSource)
 if(p.clips.some(c=>c.layerId==='parent')&&!p.layers.some(l=>l.locked))follow(structuredClone(p),p)
 const timeline={...p,clips:allProjectClips(p),workspaceSettings:p.workspaceSettings??={}}
 for(const c of timeline.clips){
 const t=q.boardStatus(c.id)
 if(process.env.KHP_AUTH && t){
   const {status,...assignment}=t
   if(status && shotReviewStatus(timeline,c)==='pending')Object.assign(assignment,{status,statusVersionId:c.active})
   writeShotWorkflow(timeline,c.id,assignment)
 }else if(t){writeShotWorkflow(timeline,c.id,{assigneeId:t.assigneeId});if(shotReviewStatus(timeline,c)!==t.status)setShotReviewStatus(timeline,c.id,t.status)}
 }
 }
 if(!process.env.KHP_AUTH && saved)for(const f of allProjectFeedback(saved.project)){if(f.status==='draft')continue;const patch=q.boardStatus(f.id);if(patch)Object.assign(f,patch)}
 return saved||{revision:1,checkpoints:[],aliasSeed:crypto.randomUUID(),project:{...emptyProject(),title:q.title}}}
window.flowSave=async saved=>q.save({saved,...flowSummary(saved.project)})

// Older Portal records have compact summaries. Refresh from the editor document
// before mapping reviews, without publishing an edit or replaying old replies.
async function startFlow(){
 if(process.env.KHP_AUTH && q.review)await Promise.all([q.initialWork(),q.review.load()])
 const data=q.data
 if(data?.saved?.project){
  focusFlowSource(data.saved.project,q.source)
  Object.assign(data,flowSummary(data.saved.project))
  q.syncTasks?.(data,data)
  // A failed projection is already scheduled for retry by the desk.
  await q.syncTasks?.settle().catch(()=>{})
 }
 await reel59()
}

import {prepareSourceFile} from './src/editor/media/prepareSource'
async function reel59(){
 const roll=await q.roll59?.()
 if(!roll||q.view)return
 const saved=structuredClone(window.flowLoad()),p=saved.project
 const fresh=roll.files.filter(f=>!p.imported59?.includes(f.id)&&(!process.env.KHP_AUTH||!p.clips.some(c=>c.id===f.id&&c.versions.length))).sort((a,b)=>a.at-b.at)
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
 const id=process.env.KHP_AUTH?f.id:crypto.randomUUID(),active=crypto.randomUUID()
 if(process.env.KHP_AUTH){
   const unfinished=p.clips.find(c=>c.id===id)
   if(unfinished){
     time=unfinished.start
     p.clips=p.clips.filter(c=>c.id!==id)
   }
   duration=Math.round(duration*24)/24
 }
 let n=p.clips.length+1;while(p.shots['1_'+n])n++
 const name='1_'+n
 const filename=process.env.KHP_AUTH&&f.type.startsWith('image')?f.name+'.still.webm':f.name
 p.clips.push({id,name,layerId:process.env.KHP_AUTH?p.layers[0].id:'parent',parentId:null,start:time,offset:0,length:duration,active,edited:f.at,editor:f.by,versions:[{id:active,filename,mediaId,duration,stage:'Not Set',author:f.by,created:f.at,thumbnail}]})
 p.shots[name]={};time+=duration;(p.imported59??=[]).push(f.id)
 }
 await window.flowSave(saved)
}

const root=createRoot(document.getElementById('editor'))
if(process.env.KHP_AUTH)q.dispose=()=>root.unmount()
startFlow().then(()=>{if(q.frame===null)return;root.render(<Workspace projectId={q.documentKey} session={session} feedbackId={q.source} onFiles={q.home}/>)}).catch(e=>{document.getElementById('editor').textContent='SceneFlow could not open. '+e.message+' · Reopen to retry.'})
