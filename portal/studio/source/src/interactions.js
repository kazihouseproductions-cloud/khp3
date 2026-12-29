let priorPopup=null;
const popupHistory=[];
const dialogBox=$('#modal');
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!dialogBox.open||!b||!dialogBox.contains(b)||!['staffInfo','open','commentAt','edit','quickField','plan','reply','sub','schedule','photoView','gallerySlide','compareTask','stageThread','pdf','addResource','askChange','caption','showTask','fromMsg','dm','status','taskchat'].includes(b.dataset.act.split(':')[0]))return;
 const snapshot={node:dialogBox.firstElementChild,current,detailTab,activeThread,directPeer,y:dialogBox.scrollTop};priorPopup=snapshot;setTimeout(()=>{if(priorPopup===snapshot)priorPopup=null},0);
},true);
function popupBack(){const item=popupHistory.pop();if(!item)return close();const want=((localStorage.cueDock==='yes'||page==='My tasks'&&layout==='Sheet')&&innerWidth>=960&&!!item.node.querySelector('.taskSurface')||innerWidth>=960&&!!item.node.querySelector('.dashSide35,.pjInspect'));if(want!==dialogBox.classList.contains('dock')){dialogBox.close();dialogBox.classList.toggle('dock',want);if(want){unlockPage();dialogBox.show()}else{lockPage();dialogBox.showModal()}}dialogBox.replaceChildren(item.node);current=item.current;detailTab=item.detailTab;activeThread=item.activeThread;directPeer=item.directPeer;dialogBox.scrollTop=item.y;if($('#directLog')||$('#replyLog')||$('#taskLog'))refreshLive()}
function outside(e){const r=dialogBox.getBoundingClientRect();return e.target===dialogBox&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)}
let backdropDown=false;dialogBox.addEventListener('pointerdown',e=>backdropDown=outside(e));dialogBox.addEventListener('click',e=>{if(backdropDown&&outside(e)&&!$('#galleryFiles')&&!$('#compareWall'))close();backdropDown=false});
const fieldNames={'Assigned to':'people',Supervisor:'supervisor',Department:'team',Priority:'priority','Estimated work':'estimate'};
function factValue(t,label,value){
 if(['Start date','Due date'].includes(label)&&(worksOn(t)||canPlan(t)))return btn(E(value||'Set date'),'schedule:'+t.id,'dateLink');
 if(manages(t)&&fieldNames[label])return btn(E(value||'Choose'),'quickField:'+t.id+'|'+fieldNames[label],'dateLink');
 return '<b>'+E(value)+'</b>';
}
function quickField(key){
 const [id,field]=key.split('|'),t=tget(id);if(!t||!manages(t))return;
 const name=Object.keys(fieldNames).find(k=>fieldNames[k]===field);
 if(field==='estimate')return plan(id);
 const contents=field==='people'?peoplePicker(t):'<label>'+name+(field==='team'?departmentSelect('value',t.team):'<select name="value">'+(field==='priority'?opts(['High','Normal','Low'],['High','Normal','Low'][(t.priority||2)-1]):opts(db.people,t.supervisor||leadFor(t.team)))+'</select>')+'</label>';
 modal(name,'<form class="form" id="quickField"><small>'+E(t.title)+'</small>'+contents+'<button class="primary">Save</button></form>');
 const f=$('#quickField');f.onsubmit=async e=>{e.preventDefault();if(await save(()=>{
 if(field==='people'){t.assignees=selectedPeople(f);t.owner=t.assignees[0]||''}
 if(field==='priority')t.priority=['High','Normal','Low'].indexOf(f.elements.value.value)+1;
 if(field==='supervisor')t.supervisor=f.elements.value.value;
 if(field==='team'&&t.team!==f.elements.value.value){t.team=f.elements.value.value;t.supervisor=leadFor(t.team)}
 db.messages.push(msg(id,'Updated '+name.toLowerCase()+'.','Planning'))
 })){if(popupHistory.length)popupHistory.pop();detail(id)}}
}
function commentActivity(){
 const comments=db.messages.filter(m=>(!m.direct||m.direct.includes(actor))&&(m.reply||['Update','Feedback','Progress','Comment'].includes(m.kind))).slice().sort((a,b)=>b.time.localeCompare(a.time));
 modal('Activity',comments.map(m=>'<button class="notice" data-act="'+('commentAt:'+E(m.id))+'">'+(!seen(m)&&m.by!==actor?'<i class="readDot"></i>':'')+'<span><b>'+E(m.by)+'</b> · '+E(m.direct?'Direct message':tget(m.task)?.title||channelOf(m))+'<small>'+E(m.text||'Shared a photo')+'</small></span></button>').join('')||'<p class="empty">Comments and replies will appear here.</p>')
}
let directPeer='';
function directPeople(){modal('Direct messages',db.people.filter(p=>p!==actor).map(p=>btn(E(p)+(db.messages.some(m=>m.direct?.includes(actor)&&m.by===p&&!seen(m))?' <i class="readDot"></i>':''),'dm:'+p,'notice')).join(''))}
const directItems=p=>db.messages.filter(m=>m.direct?.includes(actor)&&m.direct.includes(p));
const directHistory=p=>chatHistory(directItems(p).filter(m=>!m.reply),true,true);
function openDirect(p){if(!db.people.includes(p)||p===actor)return;directPeer=p;if(page==='Team feed'&&!dialogBox.open){switchPanel('DM chat');return}modal(p,'<div class="messageLog" id="directLog">'+directHistory(p)+'</div>'+composer('directForm','Message '+p,true));markRead(directItems(p));bindComposer($('#directForm'),()=>({task:'',to:p,direct:[actor,p]}));scrollEnd($('#directLog'))}
function bindRecorder(form){
 const control=form.querySelector('[data-record]');if(!control)return;
 const photo=form.elements.photo,status=form.querySelector('#mediaStatus'),send=form.querySelector('[type=submit]');let recorder;
 control.onclick=async()=>{
 if(recorder?.state==='recording'){recorder.stop();return}
 let stream;control.disabled=true;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:true});if(!form.isConnected){stream.getTracks().forEach(t=>t.stop());return}recorder=new MediaRecorder(stream);const chunks=[];
 const watcher=new MutationObserver(()=>{if(!form.isConnected&&recorder.state==='recording')recorder.stop()});watcher.observe(document.body,{childList:true,subtree:true});
 recorder.ondataavailable=e=>chunks.push(e.data);recorder.onstop=()=>{watcher.disconnect();stream.getTracks().forEach(t=>t.stop());if(!form.isConnected)return;form.voiceClip=new Blob(chunks,{type:recorder.mimeType});form.querySelector('.voiceDraft')?.remove();const draft=document.createElement('div');draft.className='voiceDraft';draft.innerHTML='<span>Voice note ready</span><button type="button">Remove</button>';draft.querySelector('button').onclick=()=>{form.voiceClip=null;draft.remove();photo.disabled=false};form.prepend(draft);send.disabled=false;control.innerHTML=I('mic');control.ariaLabel='Record voice note';status.textContent=''};
 recorder.start();photo.value='';form.querySelector('.photoPreview').hidden=true;photo.disabled=true;control.textContent='■';control.ariaLabel='Stop recording';status.textContent='Recording… Tap stop when finished.';send.disabled=true
 }catch{stream?.getTracks().forEach(t=>t.stop());note('Allow microphone access to record a voice note.')}finally{control.disabled=false}
 };
}
function photoViewer(id){
 const origin=dialogBox.open?dialogBox:$('#chatLog');let ids=Array.from(origin?.querySelectorAll('[data-act^="photoView:"]')||[],b=>b.dataset.act.slice(10));ids=[...new Set(ids)];if(!ids.includes(id))ids=[id];
 const images=ids.map(key=>db.messages.find(m=>m.id===key)).filter(m=>m?.media?.type?.startsWith('image/')&&(!m.direct||m.direct.includes(actor)));if(!images.length)return;
 modal('Photos','<div class="photoSlides">'+images.map(m=>'<figure><img src="'+E(m.media.url)+'" alt="Photo by '+E(m.by)+'"><figcaption>'+E(m.by)+'</figcaption></figure>').join('')+'</div><div class="slideControls"><button class="tab" id="prevPic">Previous</button><span id="photoCount"></span><button class="tab" id="nextPic">Next</button></div><div id="photoReactions"></div>');
 const strip=dialogBox.querySelector('.photoSlides');let i=Math.max(0,images.findIndex(m=>m.id===id));
 function update(){const m=images[i];$('#photoCount').textContent=(i+1)+' of '+images.length;$('#prevPic').disabled=!i;$('#nextPic').disabled=i===images.length-1;$('#photoReactions').innerHTML=reactionButtons(db.messages.find(x=>x.id===m.id));attachSketch35($('#photoReactions'),{m,f:m.media,key:m.id+'|0'})}
 function jump(n,smooth){i=n;strip.scrollTo({left:strip.clientWidth*n,behavior:smooth?'smooth':'instant'});update()}
 strip.onscroll=()=>{const n=Math.round(strip.scrollLeft/Math.max(1,strip.clientWidth));if(n!==i&&images[n]){i=n;update()}};
 $('#prevPic').onclick=()=>jump(Math.max(0,i-1),true);$('#nextPic').onclick=()=>jump(Math.min(images.length-1,i+1),true);jump(i,false);
}
function reactionButtons(m){return ['👍','❤️','🎉'].map(icon=>{const people=m.reactions?.[icon]||[];return '<button class="tab '+(people.includes(actor)?'sel':'')+'" aria-pressed="'+people.includes(actor)+'" data-act="reactPhoto:'+E(m.id)+'|'+icon+'">'+icon+' '+people.length+'</button>'}).join('')}
async function reactPhoto(key){const [id,icon]=key.split('|'),m=db.messages.find(m=>m.id===id);if(!m)return;if(await save(()=>{const r=m.reactions||={};let users=r[icon]||[];r[icon]=users.includes(actor)?users.filter(p=>p!==actor):[...users,actor]}))$('#photoReactions').innerHTML=reactionButtons(m)}

function commentAt(id){
 const m=db.messages.find(x=>x.id===id);if(!m)return;
 if(m.direct){if(!m.direct.includes(actor))return;openDirect(m.direct.find(p=>p!==actor))}else openReplies(m.reply||m.id);
 const line=dialogBox.querySelector('[data-message="'+CSS.escape(id)+'"]');if(line){line.scrollIntoView({block:'center'});line.classList.add('activeComment')}
}
