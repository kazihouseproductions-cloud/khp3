let activeThread='',channelDrafts=new Map();
const initials=s=>s.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase();
const channelOf=m=>{const board=m.board||m.reply&&db.messages.find(parent=>parent.id===m.reply)?.board;return board&&tget(board)?boardChannelName(tget(board)):m.channel||tget(m.task)?.team||'Studio'};
const threadItems=id=>db.messages.filter(m=>(!m.direct||m.direct.includes(actor))&&(m.id===id||m.reply===id));
function taskIdsFor(m){
 const parent=m.reply&&db.messages.find(x=>x.id===m.reply);
 const tagged=message=>(message?.mentions||[]).filter(r=>r?.kind==='Task').map(r=>r.id)
 return [...new Set([m.task,...(m.linked||[]),...tagged(m),parent?.task,...(parent?.linked||[]),...tagged(parent)].filter(Boolean))];
}
function chatLine(m,context,allowReply=true){
 const time=new Date(m.time).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}),thread=m.reply||m.id,answers=db.messages.filter(x=>x.reply===thread).length;
 const badges=(context?taskIdsFor(m):(m.linked||[]).filter(id=>id!==current)).filter(id=>!m.mentions?.some(r=>r.kind==='Task'&&r.id===id)).map(id=>{let item=tget(id);return item&&recallable(item)?btn(E(item.title),'showTask:'+id,'taskRef','tasks'):''}).join('')+(typeof portalWorkLinks==='function'?portalWorkLinks(m):'');
 return '<article tabindex="0" data-message="'+E(m.id)+'" class="chatLine '+(humanMessage(m)?'':'autoNotice ')+(m.by===actor?'mine':'')+'"><span class="chatAvatar" style="--shade:'+colors[Math.max(0,db.people.indexOf(m.by))%4]+'">'+portrait(m.by)+'</span><div><div class="chatBy"><b>'+E(m.by)+'</b><time>'+E(time)+'</time>'+(!humanMessage(m)?'<small class="autoUpdate">'+I('clock')+' Update</small>':m.kind==='Feedback'?'<small>Feedback</small>':'')+'</div>'+stageLine(m)+'<p>'+markedText(deskText(m))+'</p>'+messageMedia(m)+badges+'<div class="msgTools">'+(allowReply&&answers?replySummary(thread):btn('Reply',allowReply?'reply:'+thread:'focusReply','quietReply','chat'))+reactControl(m)+'<button type="button" class="messageMore" aria-label="Message options">⋯</button>'+(m.pinned?'<small class="pinnedLabel">Pinned</small>':'')+'</div></div></article>';
}
function chatHistory(messages,context=true,allowReply=true,updates=false){
 let previous='';return messages.filter(m=>updates||humanMessage(m)||detailed()||activeThread===m.id).slice().sort((a,b)=>a.time.localeCompare(b.time)).map(m=>{let d=iso(new Date(m.time)),heading=d===previous?'':'<div class="dateDivider"><span>'+(d===today()?'Today':d===add(today(),-1)?'Yesterday':fmt(d,{month:'short',day:'numeric',year:'numeric'}))+'</span></div>';previous=d;return heading+chatLine(m,context,allowReply)}).join('');
}
function feed(){
 if(feedPanel)return feedPanelView();if(feedHome)return channelHome();if(tget(talkTask))return talkFeed(tget(talkTask));
 return '<section class="feedStream"><div class="feedBar">'+btn('','channelHome','channelBack','left')+'<button class="channelIdentity" data-act="chooseChannel" aria-label="Choose channel"><b># '+E(channelLabel(feedTeam))+'</b></button><button type="button" data-act="starChannel" aria-label="Star channel" aria-pressed="'+channelStars().includes(feedTeam)+'">'+(channelStars().includes(feedTeam)?'★':'☆')+'</button><button data-act="membersChannel" class="channelMembers" aria-label="Channel members">'+channelMembers(feedTeam).slice(0,5).map(initialsBadge).join('')+'</button></div><div class="channelTabs">'+btn('Chat','feed:Updates','tab '+(feedType==='Updates'?'sel':''),'chat')+btn('<span>Media &amp; links</span>','feed:Resources','tab '+(feedType!=='Updates'?'sel':''),'link')+'<button class="modeButton" data-act="viewMode" aria-label="Channel alerts" aria-pressed="'+detailed()+'">'+I('bell')+(detailed()?' Updates on':'')+'</button>'+'</div><div class="chatPanel"><div class="conversation"><div id="chatLog" class="chatLog">'+channelHistory()+'</div>'+ (feedType!=='Updates'?'':composer('chatForm','Message #'+channelLabel(feedTeam),true))+'</div></div>'+feedDock()+'</section>';
}
function messagesForChannel(s){return notifications().some(m=>channelOf(m)===s)}
function bindChat(){
 if(feedPanel==='DM chat'){markRead(directItems(directPeer));bindComposer($('#directForm'),()=>({task:'',to:directPeer,direct:[actor,directPeer]}));scrollEnd($('#directLog'));return}if(feedHome||feedPanel)return;document.querySelector('.channelBack').ariaLabel='Back to channels';
 if(!$('#chatForm'))return;const f=$('#chatForm'),key=actor+'|'+(talkTask||feedTeam),text=f.elements.body,draft=channelDrafts.get(key);
 if(draft){text.value=draft.text;f.dataset.ref=draft.ref||''}
 if(tget(talkTask))threadRoutes(tget(talkTask),f);const remember=()=>channelDrafts.set(key,{text:text.value,ref:f.dataset.ref||''});text.oninput=remember;
 bindComposer(f,()=>{const t=tget(talkTask);if(t)return {task:t.id,...stageContext(t,f.closest('.taskFeed')),postChannels:threadDestinations(t)};const board=visibleProjects().find(p=>boardChannelName(p)===feedTeam);return board?{task:board.id,board:board.id}:{task:'',channel:feedTeam}},true,remember);scrollEnd($('#chatLog'));readVisibleChannel();
}
function openReplies(id){
 const parent=db.messages.find(m=>m.id===id);if(!parent||parent.direct&&!parent.direct.includes(actor))return;
 if(page==='Team feed'&&matchMedia('(min-width:960px)').matches&&!dialogBox.open)return openSideThread(parent);
 activeThread=id;current=parent.task||'';const items=threadItems(id),task=taskIdsFor(parent).map(tget).find(recallable);
 modal(task?.title||(parent.direct?'Thread with '+parent.direct.find(p=>p!==actor):'Thread in #'+channelOf(parent)),'<div class="threadUtilities"><button type="button" aria-label="Thread alerts" aria-pressed="'+detailed()+'" data-act="threadAlerts">'+I('bell')+(detailed()?' Updates on':'')+'</button>'+btn('','threadMedia:'+id,'tab','layers')+btn('','threadResources:'+id,'tab','link')+'</div><div id="replyLog" class="messageLog">'+chatHistory(items,false,false)+'</div>'+composer('replyBox','Add a reply',true));
 threadNavigation();$('#modal [data-act^=threadMedia]').ariaLabel='Thread media';$('#modal [data-act^=threadResources]').ariaLabel='Thread resources';const heading=$('#modal h2');heading.innerHTML='<b>Thread</b><small>'+E(task?.title||(parent.direct?'Direct message':'# '+channelOf(parent)))+'</small>';markRead(items);bindComposer($('#replyBox'),()=>({task:parent.task||'',reply:id,to:parent.by,channel:channelOf(parent),...(parent.direct?{direct:parent.direct}:{})}));scrollEnd($('#replyLog'));
}
function threadDot(messages){return '<i aria-hidden="true" class="readDot '+(messages.some(m=>m.by!==actor&&!seen(m))?'':'seenDot')+'"></i>'}
function channelHistory(){if(tget(talkTask))return stageLog(tget(talkTask),taskMessages(talkTask));
 const items=db.messages.filter(m=>!m.direct&&messageInChannel(m,feedTeam));
 if(feedType==='Resources')return assetBrowser(items);return feedType==='Media gallery'?channelGallery(items):chatHistory(items.filter(m=>!m.reply&&(detailed()||humanMessage(m))));
}
function scrollEnd(log){if(log)log.scrollTop=log.scrollHeight}
function updateLog(log,html){if(!log||log.innerHTML===html)return;const nearEnd=log.scrollHeight-log.clientHeight-log.scrollTop<65;log.innerHTML=html;if(nearEnd)scrollEnd(log)}
function composer(id,label,attachments=false,tasks){
 const textId=id==='chatForm'?'chatText':id==='replyBox'?'replyText':'taskText';
 const link='<button type="button" class="attachBtn recall" aria-label="Find or create task">'+I('tasks')+'</button>';
 const tools='<button type="button" data-sketch59 class="attachBtn" title="Sketch" aria-label="Sketch">✎</button><label class="attachBtn"  aria-label="Attach photos or documents">'+I('camera')+'<input type="file" name="photo" multiple accept="image/*,video/mp4,.pdf,.txt,.csv,.doc,.docx,.pptx,.xlsx,.zip,.psd,.ai,.moho,.blend,.aep,.tif" hidden></label>'+(attachments?'<button type="button" class="attachBtn" aria-label="Record voice note" data-record>'+I('mic')+'</button>':'');
 return '<form id="'+id+'" class="composer singleComposer"><div class="photoPreview" hidden><img alt="Selected photo"><span class="filePreview"></span><button aria-label="Remove photo" type="button">×</button></div><div class="pickedTask" hidden></div><div class="inputBar"><div class="composeTools">'+tools+link+'</div><textarea rows="1" id="'+textId+'" name="body" enterkeyhint="send" aria-label="'+E(label)+'" placeholder="'+E(label)+'…"></textarea><button type="submit" class="sendBtn" aria-label="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 4 18 8-18 8 3-7 9-1-9-1z" fill="currentColor"/></svg></button></div>'+(attachments?'<small id="mediaStatus"></small>':'')+'</form>';
}
async function deliver(message){
 if(!qParams.has('localModule'))message=prepareMessage(message,db.messages.concat(portalTeamRows()),db.tasks)
 message.mentions=deskTags(message.text);routeMessage(message);
 if(!message.reference||message.reference.kind==='writer')message.reference=await qResolve(message.text)||message.reference
 if(message.reference)message.reference=portalMessageReference(message.reference)
 message=await sendPortalTeams(message)
 if(!message)return
 let response;
 for(let attempt=0;attempt<2;attempt++){
 try{response=await portalRequest('/api/message',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)});if(response.ok)break;if(response.status<500)break}catch(e){if(attempt===1)throw Error('Couldn’t send. Your draft is ready to retry.')}
 }
 if(!response?.ok)throw Error((await response?.json().catch(()=>null))?.error||'Couldn’t send. Your draft is ready to retry.');
 const result=await response.json();const prior=structuredClone(result.data);prior.messages=prior.messages.filter(m=>m.id!==message.id);rememberChange({data:prior,before:JSON.stringify(prior)===JSON.stringify(db)?rev:null,revision:result.revision});db=result.data;rev=result.revision;syncPortalThreads();refreshLive();
}
function bindComposer(form,context,attachments=false,onChange=()=>{}){
 const text=form.elements.body,send=form.querySelector('[type="submit"]'),photo=form.elements.photo;
 let pending=false,lastAttempt=null;
 function resize(){text.style.height='auto';text.style.height=Math.min(120,text.scrollHeight)+'px'}
 text.addEventListener('input',resize);send.addEventListener('pointerdown',e=>{if(document.activeElement===text)e.preventDefault()});
 bindRecall(form,context,onChange);bindRecorder(form,context);const preview=form.querySelector('.photoPreview');
 function clearPhoto(){photo.value='';preview.hidden=true;preview.querySelector('img').removeAttribute('src')}
 preview.querySelector('button').onclick=clearPhoto;
 photo.onchange=()=>{const file=photo.files[0];if(!file)return clearPhoto();text.blur();const doc=!file.type.startsWith('image/');preview.querySelector('img').hidden=doc;preview.querySelector('.filePreview').textContent=doc?file.name:photo.files.length>1?photo.files.length+' photos':'';if(doc){preview.hidden=false;return}const reader=new FileReader();reader.onload=()=>{if(photo.files[0]!==file)return;preview.querySelector('img').src=reader.result;preview.hidden=false};reader.readAsDataURL(file)};
 text.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!e.repeat)form.requestSubmit()}};
 form.onsubmit=async e=>{
 e.preventDefault();if(pending)return;
 const original=text.value,body=original.trim(),file=photo?.files[0],target=context();
 const clip=form.voiceClip;const ref=tget(form.dataset.ref);if(ref&&recallable(ref)){target.linked=[ref.id];target.task||=ref.id}if(send.disabled||!body&&!file&&!clip&&!target.linked)return;
 pending=true;send.disabled=true;
 try{
 const key=JSON.stringify([body,target,Array.from(photo.files,f=>[f.name,f.size,f.lastModified])]);
 if(lastAttempt?.key!==key||lastAttempt.file!==(file||clip))lastAttempt={key,file:file||clip,message:{...msg(target.task,body,file?'Progress':'Update'),...target}};
 const message=lastAttempt.message;message.mentions=mentioned(body);if(!body&&!file&&!clip&&ref)message.text='Shared a task';
 if((file||clip)&&!message.media){message.media=await uploadMedia(file||clip);if(file)message.media.filename=file.name;if(clip&&!body)message.text='Voice note'}
 if(photo.files.length>1){message.photos||=[message.media];for(const next of Array.from(photo.files).slice(message.photos.length))message.photos.push({...await uploadMedia(next),filename:next.name})}await deliver(message);lastAttempt=null;form.dataset.ref='';paintRef(form);if(clip){form.voiceClip=null;photo.disabled=false;form.querySelector('.voiceDraft')?.remove()}
 if(text.value===original)text.value='';if(file&&photo.files[0]===file){clearPhoto();text.blur()}
 resize();onChange();
 scrollEnd(form.parentElement?.querySelector('.messageLog,.chatLog'));
 }catch(err){note(err.message)}finally{pending=false;send.disabled=false}
 };
}
function sizeViewport(){const v=window.visualViewport;document.documentElement.classList.toggle('softKeyboard',!!v&&innerHeight-v.height>120);document.documentElement.style.setProperty('--usable-height',(v?.height||innerHeight)+'px');document.documentElement.style.setProperty('--visible-top',(v?.offsetTop||0)+'px')}
sizeViewport();window.visualViewport?.addEventListener('resize',sizeViewport);window.visualViewport?.addEventListener('scroll',sizeViewport);
