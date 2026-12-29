const showInfo=()=>localStorage.getItem('cue.details.'+actor)==='on';
let seenByPerson=JSON.parse(localStorage.getItem('cue.read')||'{}');
const seen=m=>(seenByPerson[actor]||[]).includes(m.id);
function markRead(messages){
 const ids=new Set(seenByPerson[actor]||[]);
 messages.forEach(m=>ids.add(m.id));
 seenByPerson[actor]=[...ids];localStorage.setItem('cue.read',JSON.stringify(seenByPerson));updateBell();
}
const unread=id=>db.messages.filter(m=>!m.direct&&(taskIdsFor(m).includes(id)||subscribedMessage(tget(id),m))&&m.by!==actor&&!seen(m));
function notifications(){
 return db.messages.filter(m=>{if(m.by===actor||seen(m)||!notifyAllowed(m))return false;
 if(m.direct)return m.direct.includes(actor);if(m.kind==='Assignment')return m.to===actor;if(humanMessage(m)&&[...channelStars(),'Studio',...departments().filter(d=>teamMembers(d).includes(actor))].some(c=>messageInChannel(m,c)))return true;if(m.mentions?.some(r=>r===actor||r.kind==="Person"&&r.id===actor))return true;const task=tget(m.task),thread=m.reply||m.id;
 return taskIdsFor(m).some(id=>[...assigned(tget(id)),tget(id)?.supervisor].includes(actor))||m.to===actor||actor===boss&&m.kind==='Approved'&&!task?.allowFinalize||db.messages.some(x=>x.by===actor&&(x.id===thread||x.reply===thread))}).reverse();
}
function updateBell(){let b=$('#bell');if(!b||!db)return;let n=notifications().length;b.innerHTML=I('bell')+(n?'<i class="readDot"></i>':'');paintUnreadBadge(n);for(const link of document.querySelectorAll('[data-act="nav:My tasks"]'))link.classList.toggle('newAssignment',notifications().some(m=>m.kind==='Assignment'&&m.to===actor));b.ariaLabel='Notifications'+(n?' · '+n+' unread':'')}
function row(t,context=false,orphan=true){
 const parent49=orphan&&tget(t.parent)
 const crumb49=parent49?.parent?'<span tabindex="0" role="link" class="parent49" data-parent49="'+E(parent49.id)+'" title="Open parent task">in&nbsp;'+E(parent49.title)+'</span>':''
 let d=diff(t.due,today()),late=work(t)&&d<0;
 let soon=work(t)&&d>=0&&d<=3;let label=late?'−'+Math.abs(d)+' '+(d===-1?'day':'days'):soon?(d===0?'Due today':d+' '+(d===1?'day':'days')+' left'):fmt(t.due);
 const area=typeof context==='string'?context:context===true?'Projects':page,custom=viewLevel(area)==='Custom',flags=customFlags(area),full=viewLevel(area)==='Full'||custom;const picture=coverThumb(t,area);let thread=taskChatItems(t).filter(humanMessage);let more=taskMetadata(t,area);if(canPlan(t))more=more.replaceAll('class="rolePair"><span>Assigned</span>','class="rolePair" data-assignment="'+E(t.id)+'"><span>Assigned</span>');
 if(area==='My tasks'&&filter==='Sent'&&viewLevel(area)==='Simple')more='<small>'+assigned(t).map(initialsBadge).join('')+'</small>';
 if(area==='My tasks'&&filter!=='Project'&&projectScope==='Studio'&&viewLevel(area)==='Medium')more+='<small class="meta studioDept">'+deptChips(t)+'</small>';
 return '<div style="--portrait-size:'+imageSize(area)+'px" class="minimalRow '+(!assigned(t).length?'vacant ':'')+(custom?'customRow ':'')+(full?'fullRow '+(picture?'hasPicture ':''):'')+(page==='My tasks'&&(st(t)==='In progress'||t.status==='Returned'||t.status==='Submitted'&&t.supervisor===actor)?'actionNeeded':'')+'">'+'<div class="rowActions">'+(full&&picture?'<button class="fullPortrait" data-act="'+(area==='Module tasks'?'qsDetail:':'open:')+E(t.id)+'">'+picture+'</button>':'')+(!custom||flags.status?statusControl(t):'')+'</div>'+'<button class="rowOpen" data-act="'+(area==='Module tasks'?'qsDetail:':'open:')+E(t.id)+'">'+(full?'':picture)+'<span class="tasktext"><span class="title52"><b>'+(t.emoji&&!t.profilePhoto?'<span class="taskEmoji">'+E(t.emoji)+'</span> ':'')+E(t.title)+'</b>'+crumb49+'</span>'+more+(full&&t.seconds&&(!custom||flags.duration)?'<small class="runningTime">'+E(t.seconds)+' s</small>':'')+(viewLevel(area)!=='Simple'&&!t.stageStep&&(!custom||flags.stage)?stageChip(t.stage):'')+'</span></button>'+(!assigned(t).length&&canPlan(t)&&(!custom||flags.people)?assignShortcut(t,'Unassigned'):'')+(thread.length&&(!custom||flags.messages)?'<button class="threadIndicator" aria-label="Messages for '+E(t.title)+'" data-act="'+(area==='Module tasks'?'qsTaskChat:':'taskchat:')+E(t.id)+'">'+I('chat')+threadDot(thread)+'</button>':'')+'<button data-act="schedule:'+E(t.id)+'" aria-label="Due date for '+E(t.title)+'" class="dueControl" '+(custom&&!flags.dates?'hidden':'')+'>'+(t.status==='Complete'?completedSummary(t):'<small class="rowStart">'+(t.start?'Start '+fmt(t.start):'')+'</small><time class="'+(late?'latePill':soon?(d===0?'todayPill':'soonPill dueIn'+d) :(!t.due?'unsetValue':'rowDate'))+'" title="'+E(fmt(t.due))+'">'+(t.due&&!late&&!soon?'Due ':'')+(t.due?label:'<span class="missingMobile">'+I('calendar')+'?</span><span class="missingDesktop">Unscheduled</span>')+'</time>'+(full&&t.status!=='Complete'&&(!custom||flags.progress)?'<small class="branchPercent">'+completion(t)+'%</small>':''))+'</button>'+'</div>';
}
function coverPhotos(t){
 const files=[];for(const m of db.messages){if(m.direct||!(m.task===t.id||m.artStep===t.id||tget(m.task)?.stageStep&&tget(m.task).parent===t.id||!t.parent&&tget(m.task)&&desc(tget(m.task),t.id)))continue;
 for(const f of m.photos?.length?m.photos:[m.media])if(f?.type?.startsWith('image/')&&/^\/media\/[a-f0-9-]{36}$/i.test(f.url))files.push({url:f.url,title:f.filename||m.text||'Progress photo',time:m.time})}
 return files.reverse().sort((a,b)=>(b.time||'').localeCompare(a.time||''))
}
function coverPhoto(t){if(t.coverChoice==='none')return;const files=coverPhotos(t);return t.coverChoice&&t.coverChoice!=='latest'?files.find(f=>f.url===t.coverChoice):files[0]}
function cover(t){const photo=coverPhoto(t);return photo?'<a class="taskCover" href="'+E(photo.url)+'" target="_blank" rel="noopener"><img alt="'+E(t.title)+' cover" src="'+E(photo.url)+'"></a>':''}
const visualKey=area=>'cue.visuals.'+actor+'.'+area+(area==='My tasks'?layout:'');
function coverThumb(t,area){if(localStorage.getItem(visualKey(area))!=='on')return '';const f=coverPhoto(t);if(!t.coverChoice&&t.profilePhoto?.url||t.coverChoice==='profile'&&t.profilePhoto?.url)return '<img class="taskPortrait" src="'+E(t.profilePhoto.url)+'" alt="">';return f?'<img class="coverThumb" loading="lazy" alt="" src="'+E(f.url)+'">':''}
function coverControl(t){if(!canPlan(t)&&!worksOn(t))return '';const files=coverPhotos(t),choice=t.coverChoice||(t.profilePhoto?'profile':'latest');
 return '<label class="coverChoice">Cover image<select id="coverChoice">'+option('latest','Latest uploaded photo',choice)+(t.profilePhoto?option('profile','Profile picture',choice):'')+option('none','No cover',choice)+files.filter((f,i)=>files.findIndex(x=>x.url===f.url)===i).map((f,i)=>option(f.url,(i+1)+'. '+f.title,choice)).join('')+'</select></label>'+cover(t)
}
document.addEventListener('change',async e=>{if(e.target.id!=='coverChoice')return;const t=tget(current),v=e.target.value;if(!t||!canPlan(t)&&!worksOn(t))return;if(await save(()=>{t.coverChoice=v})){detail(t.id,'Gallery');note('Cover updated')}});

function settings(){modal('Task list view','<div class="form"><label><span>Show project, assignee and status</span><select id="details">'+opts(['Hidden','Visible'],showInfo()?'Visible':'Hidden')+'</select></label><label>Sort by<select id="taskSort">'+opts(['Schedule','Due date','Project'],sortMode==='Priority'?'Schedule':sortMode)+'</select></label>'+btn('Done','close','primary')+'</div>');$('#details').onchange=e=>{localStorage.setItem('cue.details.'+actor,e.target.value==='Visible'?'on':'off');render()};$('#taskSort').onchange=e=>{sortMode=e.target.value;localStorage.setItem('cue.sort.'+actor,sortMode);render()}}
function remind(){
 let alerts=notifications(),due=mine().filter(t=>work(t)&&(t.status==='Returned'||t.due&&t.due<=add(today(),3))).sort(order);
 let reviews=db.tasks.filter(t=>t.status==='Submitted'&&t.supervisor===actor||t.status==='Approved'&&actor===boss);
 const panel=pop($('#bell'),'Notifications',notificationLevels()+grp('Finalize first',db.tasks.filter(t=>t.status==='Approved'&&(actor===boss&&!t.allowFinalize||t.allowFinalize&&t.supervisor===actor)),'star')+changeQueue()+pendingRequests()+(alerts.length?'<h3>Unread activity</h3>'+alerts.map(m=>'<div class="noticePair"><button class="notice '+(humanMessage(m)?'':'autoNotice')+'" data-act="'+(m.task&&!humanMessage(m)?'open:'+E(m.task):'reply:'+E(m.reply||m.id))+'"><i class="readDot"></i><span><b>'+E(m.by)+'</b> · '+E(tget(m.task)?.title||channelLabel(m.channel||'Studio'))+'<small>'+E(m.text||m.kind)+'</small></span></button>'+btn('×','dismissNotice:'+m.id,'dismissNotice')+'</div>').join(''):'')+grp('Needs your attention',due,'bell')+grp('Ready for approval',reviews,'thumb')||'<p>You’re all caught up.</p>');panel.classList.add('notificationMenu');panel.addEventListener('click',e=>{if(e.target.closest('[data-act]')&&!e.target.closest('.dismissNotice'))queueMicrotask(()=>panel.remove())});
}
function afterRender(){document.querySelectorAll('[data-foldgroup]').forEach(d=>d.open=!foldedGroups.has(d.dataset.foldgroup));bindPanelTools();if($('#boardComposer'))bindProjectBoard();if(page==='Resources'||page==='Projects'&&projectPanel==='Resources')bindResources(page==='Resources'?libraryProject:selectedProject,$('#view'));paintPeek();updateBell();if(page==='Team feed')bindChat();if(page==='Calendar'){if(calendarMode==='Month')bindMonth();else bindBarDrag();bindCalendarTools()}}
function refreshLive(){
 if(qRoute)syncPortalThreads()
 if($('#stageLog'))updateLog($('#stageLog'),chatHistory(taskMessages($('#stageLog').dataset.stepid),false));
 if($('.railList')&&railTab==='Recent tasks')$('.railList').innerHTML=recentTalks();
 if($('#compareWall'))return;

 if($('#modal .activitySheet')){const s=$('#modal .activityTabs .sel')?.textContent||'All',y=dialogBox.scrollTop;activityView(s);dialogBox.scrollTop=y}
 if($('#directLog')){updateLog($('#directLog'),directHistory(directPeer));updateBell()}if($('#chatLog')){if(!$('#chatLog').contains(document.activeElement)||feedType==='Updates')updateLog($('#chatLog'),channelHistory());readVisibleChannel();updateBell()}else if($('#boardLog'))updateLog($('#boardLog'),boardHistory(selectedProject));else if(!$('#modal').open&&!$('#directForm')&&!$('#replyBox'))render();
 if($('#post')){const t=tget(current);if(!t)return;const items=taskChatItems(t);updateLog($('#taskLog'),artLog(t,items));markRead(items)}
 if($('#replyBox')){const items=threadItems(activeThread);updateLog($('#replyLog'),chatHistory(items,false,false));markRead(items)}

}
async function extraAction(a,v){
 if(await studioAction(a,v))return true;switch(a){
 case 'popupBack':popupBack();break;
 case 'quickField':quickField(v);break;
 case 'commentAt':commentAt(v);break;
 case 'comments':activityView('All');break;
 case 'activityTab':activityView(v);break;
 case 'channelHome':switchPanel('Home');break;
 case 'viewMode':localStorage.setItem('cue.alerts2.'+actor,feedType!=='Updates'||!detailed()?'on':'off');feedType='Updates';render();break;
 case 'photoView':photoViewer(v);break;
 case 'reactPhoto':await reactPhoto(v);break;
 case 'dm':openDirect(v);break;
 case 'directPeople':switchPanel('DMs');break;
 case 'company':companySetup();break;
 case 'pdf':await readPdf(v);break;
 case 'taskCalendar':openMiniCal(v);break;
 case 'askChange':askChange(v);break;
 case 'acceptChange':await reviewChange(v,true);break;
 case 'rejectChange':await reviewChange(v,false);break;
 case 'supervisorDesk':openSupervisor();break;
 case 'departments':departmentSetup();break;
 case 'status':statusMenu(v);break;
 case 'library':resourceLibrary();break;
 case 'addResource':addResource(v);break;
 case 'caption':form(tget(v));$('#editor').caption.focus();break;
 case 'schedule':schedule(v);break;
 case 'approveDate':await decideDate(v,true);break;
 case 'declineDate':await decideDate(v,false);break;
 case 'shift':{let f=$('#dateForm');f.start.value=add(f.start.value||today(),+v);f.due.value=add(f.due.value||today(),+v);break}
 case 'pickStart':movingTask=v;close();page='Calendar';calendarMode='Month';scope='Studio';chosen=tget(v).start||today();week=monday(chosen);render();break;
 case 'cancelMove':movingTask='';render();break;
 case 'pickDay':if(movingTask)await moveTo(v);else{chosen=v;week=monday(v);render();showDay(v)}break;
 case 'quickSubmit':current=v;await transition('Submitted');break;
 case 'inbox':remind();break;
 case 'threadBack':leaveThread();break;
 case 'settings':viewMenu();break;
 case 'taskchat':detail(v,'Thread');break;
 case 'captureVoice':dictate();break;
 case 'plan':plan(v);break;
 case 'dismissDay':dayPanel='';render();break;
 case 'addAtDate':showDay(chosen);break;
 case 'datedTask':capture();$('#capture').end.value=v;$('#capture').begin.value=v;break;
 case 'mode':calendarMode=v;render();break;
 case 'month':moveMonth(Number(v));break;
 case 'channel':if(feedTeam!==v){assetQuery='';assetFilter='All'}feedPanel='';feedTeam=v;feedHome=false;feedType='Updates';render();break;
 case 'focusReply':$('#replyBox textarea')?.focus();break;
 case 'reply':openReplies(v);break;
 case 'fromMsg':{let m=db.messages.find(x=>x.id===v);capture(m?.task||'',m);break}
 case 'bring':{let t=tget(v);if(t){close();page='Team feed';feedTeam=t.team;render();$('#chatForm').dataset.ref=v;paintRef($('#chatForm'));$('#chatText').focus()}break}
 
 case 'showTask':detail(v,'Overview');break;
 default:return false
 }return true;
}

function deliveryColor(score){
 return score>=100?'#186b3e':score>=90?'#637a23':score>=80?'#976500':score>70?'#b54e19':'#b82e37'
}
function completedSummary(t){
 const value=scored(t)||t.scoreOverride!=null?points(t):null
 return (value==null?'<small>100%</small>':'<small class="earnedScore" style="color:'+deliveryColor(value)+'"><span>Score</span> '+value+'%</small>')+'<time class="doneDate">'+E(doneLabel(t))+'</time>'
}
function taskTrail(t,panelTasks){
 const path=[],seen=new Set([t.id])
 for(let p=tget(t.parent);p&&!seen.has(p.id);p=tget(p.parent)){
  seen.add(p.id)
  if(!p.inboxFor)path.unshift(btn(E(p.title),(panelTasks?.includes(p)?'qsDetail:':'open:')+p.id,'textbtn'))
 }
 return path.length?'<div role="navigation" class="taskTrail" aria-label="Task parent path">'+path.join('<span aria-hidden="true">›</span>')+'</div>':''
}
