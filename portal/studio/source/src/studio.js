Object.assign(icons,{listRows:'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',tileRows:'M3 4h8v7H3zM14 4h7v12h-7zM3 14h8v6H3zM14 19h7',gridRows:'M3 4h18v16H3zM3 9h18M3 14h18M10 4v16M16 4v16',dock:'M3 4h18v16H3zM14 4v16M7 9l3 3-3 3',float:'M10 5H4v15h15v-6M12 12l9-9M14 3h7v7',rail:'M3 4h18v16H3zM10 4v16M16 9l-3 3 3 3'});
function symbolButton(label,key,icon,active=false){return '<button type="button" class="miniSymbol '+(active?'selected':'')+'" data-act="'+E(key)+'" aria-label="'+E(label)+'" title="'+E(label)+'">'+I(icon)+'</button>'}
const layoutTools=()=>'<div class="layoutTools">'+['List','Cards','Sheet'].map((x,i)=>symbolButton(x,'layout:'+x,['listRows','tileRows','gridRows'][i],layout===x)).join('')+(layout==='Sheet'?btn('Columns','columns','tab'):viewEye('My tasks'))+'</div>';
function undoDescription(u){
 if(u.label)return u.label;
 if(u.token)return 'budget change';
 if(!u.data)return 'view settings';
 const prev=u.data;
 for(const [key,label] of [['tasks','task'],['subteams','team'],['calendars','calendar'],['markers','event'],['resources','resource'],['messages','message']]){
 const old=prev[key]||[],now=db[key]||[];if(JSON.stringify(old)===JSON.stringify(now))continue;
 const added=now.find(x=>!old.some(y=>y.id===x.id)),gone=old.find(x=>!now.some(y=>y.id===x.id)),row=added||gone||now.find(x=>JSON.stringify(x)!==JSON.stringify(old.find(y=>y.id===x.id)));
 if(key==='messages'&&row?.picVotes)return 'image like';if(row?.stageStep||key==='tasks'&&row?.chosenPics)return 'stage selection';return (added?'add ':gone?'remove ':'edit ')+label+(row?.title||row?.name?' “'+(row.title||row.name)+'”':'')
 }
 return Object.keys(db).find(k=>JSON.stringify(db[k])!==JSON.stringify(prev[k]))?.replace(/([A-Z])/g,' $1').toLowerCase()||'last change'
}
function showUndo(){const b=$('#undoOffice'),u=undoStack.at(-1);if(!b)return;b.title=u?'Undo '+u.label:'Undo (⌘/Ctrl Z)';b.innerHTML='↶ Undo'}
let scheduleStart=add(today(),-3),scheduleChoice=today(),lastToday=today();
function schedulePanel(){
 const day=scheduleChoice,dates=Array.from({length:7},(_,i)=>add(scheduleStart,i)),items=dayItems(day);
 return '<section class="panel mySchedule"><div class="pad"><div class="sectionhead"><h3>'+I('calendar')+' My schedule</h3><div>'+symbolButton('Previous week','scheduleWeek:-7','left')+symbolButton('Next week','scheduleWeek:7','right')+'</div></div><small>'+fmt(scheduleStart,{month:'long',year:'numeric'})+'</small><div class="week">'+dates.map(d=>'<button class="day '+(d===today()?'actualDay ':'')+(d===day?'pickedDay':'')+'" data-act="scheduleDay:'+d+'" aria-label="'+E(fmt(d))+'" '+(d===today()?'aria-current="date"':'')+'><span>'+fmt(d,{weekday:'short'}).slice(0,2)+'</span><b>'+dt(d).getDate()+'</b>'+weekDots(d)+'</button>').join('')+'</div><div class="eyebrow muted">'+(day===today()?'Today':fmt(day,{weekday:'long'}))+' · '+fmt(day)+'</div>'+(items.map(t=>agenda(t,day)).join('')||'<p class="tiny">No starts or deadlines.</p>')+'</div>'+btn('Month calendar','miniCal:mine','footlink','calendar')+'</section>'
}
setInterval(()=>{if(lastToday===today())return;lastToday=today();scheduleStart=add(lastToday,-3);scheduleChoice=lastToday;if($('.mySchedule'))$('.mySchedule').outerHTML=schedulePanel()},30000);
const teamLabel=t=>(t.icon||'')+' '+t.name;
const teamOf=t=>db.subteams?.find(g=>g.id===t.subteamId);
const taskGroup=t=>teamOf(t)?teamLabel(teamOf(t)):(t.team||'Other');
function taskLanes(groups){
 const grouped=['Project','Department','Team'].includes(filter),tasks=[...new Set([...groups.values()].flat())],states=filter==='Completed'?['In review','Approved','Finalized']:['To plan','Assigned','Needs revision','In progress','In review','Approved','Finalized'];
 const state=t=>deliveryState(t)||statusName(t);
 const cols=grouped?[...groups]:states.map(k=>[k,tasks.filter(t=>state(t)===k)]).filter(([,jobs])=>jobs.length||filter==='Completed');
 return '<div class="lanes" tabindex="0" aria-label="Task cards">'+cols.map(([k,jobs],i)=>'<section '+(grouped?'':'data-lane="'+E(k)+'"')+' style="--tag:'+(filter==='Project'?col(jobs[0]):filter==='Department'?depColor(k):grouped?colors[i%colors.length]:({'To plan':'#788680',Assigned:'#53779c','Needs revision':'#b65f50','In progress':'#c78622','In review':'#4277c7',Approved:'#489761',Finalized:'#257154'})[k])+'"><h3>'+E(k)+' <small>'+jobs.length+'</small></h3>'+jobs.map(cardBody).join('')+'</section>').join('')+'</div>'
}
const fieldList={title:'Task',status:'Status',project:'Project',team:'Department',group:'Team',owner:'Assigned to',supervisor:'Supervisor',start:'Start',due:'Due',hours:'Hours',stage:'Stage',seconds:'Seconds',caption:'Description',creator:'Created by',submitted:'Submitted',progress:'Progress',messages:'Chat',season:'Season',episode:'Episode',scene:'Scene',shot:'Shot',priority:'Priority',taskType:'Type',score:'Score'};
const sheetKey=()=> 'desk.sheet.'+actor;
const sheetPrefs=()=>JSON.parse(localStorage.getItem(sheetKey())||'null')||{cols:Object.keys(fieldList),hide:['season','episode','scene','shot','priority','score','taskType'],width:{}};
let sheetSearch='',sheetFilter={},sheetOrder='',sheetReverse=false;
function cellValue(t,k){
 switch(k){
 case 'project':return proj(t);
 case 'status':return deliveryState(t)||statusName(t);
 case 'owner':return assigned(t).join(', ')||'Unassigned';
 case 'group':return taskGroup(t);
 case 'team':return taskDepts(t).join(', ');
 case 'messages':return db.messages.filter(m=>!m.direct&&m.task===t.id&&humanMessage(m)).length;
 case 'progress':return completion(t)+'%';
 case 'score':return scored(t)?points(t)+'%':'';
 default:return t[k]??''
 }
}
function sheetCell(t,k,depth,hasChildren,prefs){
 const val=cellValue(t,k),editable=canPlan(t)&&!['Complete','Approved'].includes(t.status),id=E(t.id),label=E(fieldList[k]+' · '+t.title);
 const attr=' aria-label="'+label+'" data-rowid="'+id+'" data-col="'+k+'"';
 if(k==='title')return '<div class="sheetName" style="padding-left:'+Math.min(70,depth*14)+'px">'+(hasChildren?btn(expandedProjectTasks.has(t.id)?'▸':'▾','branch:'+t.id,'treeArrow'):'<span>'+ (depth?'↳':'')+'</span>')+btn(E(val),'open:'+id,'textbtn')+'</div>';
 if(k==='status')return statusControl(t,true);
 if(k==='messages')return btn(String(val)+threadDot(taskChatItems(t)),'taskchat:'+t.id,'tab','chat');
 if(!editable)return E(val);
 if(k==='owner')return '<button data-assignment="'+id+'" class="sheetAssign">'+E(val)+'</button>';
 if(k==='group'||k==='supervisor'||k==='team'){
 const choices=k==='group'?(db.subteams||[]).filter(g=>g.visible||g.id===t.subteamId).map(g=>option(g.id,teamLabel(g),t.subteamId)).join(''):opts(k==='supervisor'?db.people:departments(),t[k]);
 if(k==='team'&&taskDepts(t).length>1)return btn(E(val),'open:'+id,'textbtn');
 return '<select '+attr+'>'+option('',k==='group'?'Core':'None',k==='group'?t.subteamId:t[k])+choices+'</select>'
 }
 if(k==='stage')return btn(E(val||'Set stage'),'showTask:'+id,'textbtn');
 if(k==='project')return btn(E(val),'open:'+root(t).id,'textbtn');
 if(['start','due','hours','seconds','caption','season','episode','scene','shot','priority'].includes(k))return '<input '+attr+' type="'+(['start','due'].includes(k)?'date':['hours','seconds','priority'].includes(k)?'number" min="0" step="any':'text')+'" value="'+E(val)+'">';
 return E(val)
}
function taskSheet(groups){
 const p=sheetPrefs(),keys=p.cols.filter(k=>!p.hide.includes(k)),items=[...new Set([...groups.values()].flat())],all=new Map(items.map(t=>[t.id,t]));
 if(filter==='All tasks')for(const t of db.tasks)if(t.parent&&items.some(a=>desc(t,a.id)))all.set(t.id,t);
 const rows=[...all.values()],match=t=>Object.entries(sheetFilter).every(([k,v])=>!v||String(cellValue(t,k))===v)&&(!sheetSearch||Object.keys(fieldList).some(k=>String(cellValue(t,k)).toLowerCase().includes(sheetSearch.toLowerCase())));
 const filtered=rows.filter(match),ids=new Set(filtered.map(t=>t.id)),kids=new Map();
 for(const t of filtered){const parent=ids.has(t.parent)?t.parent:'';if(!kids.has(parent))kids.set(parent,[]);kids.get(parent).push(t)}
 if(sheetOrder)for(const a of kids.values())a.sort((x,y)=>(sheetReverse?-1:1)*String(cellValue(x,sheetOrder)).localeCompare(String(cellValue(y,sheetOrder)),undefined,{numeric:true}));
 function walk(parent,depth){return (kids.get(parent)||[]).map(t=>'<tr>'+keys.map(k=>'<td>'+sheetCell(t,k,depth,kids.has(t.id),p)+'</td>').join('')+'</tr>'+(expandedProjectTasks.has(t.id)?'':walk(t.id,depth+1))).join('')}
 return '<div class="sheetTools"><input id="sheetSearch" type="search" placeholder="Search tasks" value="'+E(sheetSearch)+'">'+['project','team','group','owner','status'].map(k=>'<select data-sheet-filter="'+k+'" aria-label="Filter '+fieldList[k]+'">'+option('',fieldList[k],sheetFilter[k])+[...new Set(rows.map(t=>cellValue(t,k)).filter(Boolean).concat(sheetFilter[k]||[]))].sort().map(v=>option(v,v,sheetFilter[k])).join('')+'</select>').join('')+btn('Reset','sheetReset','tab')+'<small>'+filtered.length+' tasks</small></div><div class="sheetScroll"><table><colgroup>'+keys.map(k=>'<col style="width:'+(p.width[k]||(k==='title'?290:k==='caption'?260:160))+'px">').join('')+'</colgroup><thead><tr>'+keys.map(k=>'<th>'+btn(fieldList[k]+(sheetOrder===k?(sheetReverse?' ↓':' ↑'):''),'sortSheet:'+k,'textbtn')+'<i data-width="'+k+'"></i></th>').join('')+'</tr></thead><tbody>'+walk('',0)+'</tbody></table></div>'
}
function columnsMenu(anchor){
 const p=sheetPrefs(),el=pop(anchor,'Sheet columns','<b>Sheet columns</b><div class="columnList"></div>');
 const body=el.querySelector('.columnList');
 function draw(){body.innerHTML=p.cols.slice(1).map((k,i)=>'<div><label><input type="checkbox" data-fieldkey="'+k+'" '+(p.hide.includes(k)?'':'checked')+'>'+fieldList[k]+'</label><button data-shift="-1" data-index="'+(i+1)+'">↑</button><button data-shift="1" data-index="'+(i+1)+'">↓</button></div>').join('')}
 function apply(){localStorage.setItem(sheetKey(),JSON.stringify(p));refreshSheet();draw()}
 body.onchange=e=>{const k=e.target.dataset.fieldkey;p.hide=e.target.checked?p.hide.filter(x=>x!==k):p.hide.concat(k);apply()};
 body.onclick=e=>{const i=+e.target.dataset.index,j=i+Number(e.target.dataset.shift);if(j>0&&j<p.cols.length){[p.cols[i],p.cols[j]]=[p.cols[j],p.cols[i]];apply()}};draw()
}
function refreshSheet(){
 const old=$('.sheetScroll'),x=old?.scrollLeft||0,y=old?.scrollTop||0;
 const holder=document.createElement('div');holder.innerHTML=scopedHome();for(const k of ['.sheetScroll','.sheetTools'])$(k)?.replaceWith(holder.querySelector(k));if($('.sheetScroll'))$('.sheetScroll').scrollTo(x,y)
}
document.addEventListener('input',e=>{if(e.target.id==='sheetSearch'){sheetSearch=e.target.value;const i=e.target.selectionStart;refreshSheet();$('#sheetSearch').focus();$('#sheetSearch').setSelectionRange(i,i)}});
document.addEventListener('change',async e=>{
 const el=e.target,k=el.dataset.col,t=tget(el.dataset.rowid);
 if(el.dataset.sheetFilter){sheetFilter[el.dataset.sheetFilter]=el.value;refreshSheet();return}
 if(!k||!t||!canPlan(t)||!el.checkValidity())return;
 let value=el.value.trim();if(k==='title'&&!value||k==='due'&&value&&t.start&&value<t.start||k==='start'&&value&&t.due&&value>t.due){note('Check the task name or date range');refreshSheet();return}
 if(el.type==='number')value=Number(value);
 await save(()=>{const prior=assigned(t);
 if(k==='group'){t.subteamId=value;if(value){t.team=routeDepartment('team/'+value);t.departments=[t.team]}t.assignedDept='';assignmentAlerts(t,prior)}
 else if(k==='team'){t.team=value;t.departments=value?[value]:[];t.subteamId=t.assignedDept=''}
 else t[k]=value;
 if(k==='team'||k==='group')for(const s of artSteps(t))Object.assign(s,{team:t.team,departments:t.departments,subteamId:t.subteamId})
 },refreshSheet)
});
document.addEventListener('pointerdown',e=>{
 const k=e.target.dataset.width;if(!k)return;e.preventDefault();const p=sheetPrefs(),th=e.target.parentElement,col=$('.sheetScroll colgroup').children[th.cellIndex],start=th.offsetWidth,x=e.clientX;
 e.target.setPointerCapture(e.pointerId);e.target.onpointermove=ev=>{p.width[k]=Math.max(k==='title'?170:95,start+ev.clientX-x);col.style.width=p.width[k]+'px'};e.target.onpointerup=()=>{e.target.onpointermove=null;localStorage.setItem(sheetKey(),JSON.stringify(p))}
});
let talkTask='',railTab='Channels',galleryState=null;
const taskMessages=id=>db.messages.filter(m=>!m.direct&&(subscribedMessage(tget(id),m)||taskIdsFor(m).includes(id)||m.artStep===id||tget(m.artStep||m.task)?.parent===id&&tget(m.artStep||m.task)?.stageStep));
function talkFeed(t){
 return '<section class="feedStream taskFeed" data-talk="'+E(t.id)+'"><div class="feedBar">'+btn('','channelHome','channelBack','left')+'<strong>'+E(t.title)+'</strong>'+symbolButton('Open overview','showTask:'+t.id,'float')+'</div><div class="channelTabs">'+btn('Chat','feed:Updates','tab '+(feedType==='Updates'?'sel':''))+btn('Gallery','taskGallery:'+t.id,'tab')+btn('Resources','taskResources:'+t.id,'tab')+btn(detailed()?'Updates on':'Updates','viewMode','tab '+(detailed()?'sel':''),'bell')+'</div><div class="chatPanel"><div class="conversation"><div id="chatLog" class="chatLog">'+artLog(t,taskMessages(t.id))+'</div>'+artTools(t)+composer('chatForm','Message '+t.title,true)+'</div></div>'+feedDock()+'</section>'
}
function railContents(){
 return '<div class="railTabs">'+['Channels','Recent tasks'].map(k=>btn(k,'railTab:'+k,'tab '+(railTab===k?'sel':''))).join('')+'</div><div class="railList">'+(railTab==='Channels'?btn('New channel','newChannel','navitem','plus')+channelNames().sort((a,b)=>Number(channelStars().includes(b))-Number(channelStars().includes(a))).map(channelEntry).join(''):recentTalks())+'</div>'
}
function bindRail(){
 const el=$('.messagesDesk');if(!el)return;
 const size=n=>el.style.setProperty('--railWidth',Math.min(400,Math.max(164,Math.min(el.clientWidth*.42,n)))+'px');
 size(+localStorage.studioRail||226);
 const drag=el.querySelector('.railGrip');drag.onpointerdown=e=>{e.preventDefault();drag.setPointerCapture(e.pointerId);drag.onpointermove=ev=>size(ev.clientX-el.getBoundingClientRect().left);drag.onpointerup=()=>{drag.onpointermove=null;localStorage.studioRail=parseFloat(el.style.getPropertyValue('--railWidth'))}};
 const restore=el.querySelector('.railRestore');if(restore)restore.innerHTML=I('rail')
}
function currentStage(t){return t.stageStep?t:artSteps(t).find(s=>s.status!=='Complete'&&s.stage===t.stage)||artSteps(t).find(s=>s.status!=='Complete')||artSteps(t).at(-1)}
const stageOf=m=>tget(m.artStep)|| (tget(m.task)?.stageStep?tget(m.task):null);
function stageLine(m){
 const s=stageOf(m);return !s?'':'<button type="button" class="stageThread" data-act="stageThread:'+E(s.id)+'">'+E(s.title)+' ›</button>'
}
function stageContext(t,host){
 const id=host?.querySelector('[data-stage-target]')?.value??currentStage(t)?.id;
 return {artStep:id||'',variations:!!id}
}
function stageTools(t){
 const steps=artSteps(t);if(!steps.length)return '';
 const active=currentStage(t);
 return '<div class="artTools"><label>Post to <select data-stage-target aria-label="Post to stage">'+steps.map(s=>option(s.id,s.title,s.id===active?.id?s.id:'')).join('')+option('','General',active?.id)+'</select></label>'+btn('Compare images','compareTask:'+t.id,'tab')+'</div>'
}
function stageLog(t,ms,images=false){
 if(images)return taskMessages(t.id).filter(m=>stageOf(m)&&m.media).map(messageMedia).join('');
 return chatHistory(artSteps(t).length?taskMessages(t.id):ms,!t.parent,true)
}
function variation(m,f,i,pic){
 const s=stageOf(m);if(!s)return pic;
 const k=m.id+'|'+i,votes=m.picVotes?.[i]||[],picked=(s.chosenPics||[s.chosenPic]).includes(f.url);
 return '<div class="variation '+(picked?'pickedArt':'')+'">'+pic+'<div>'+btn(I('thumb')+(votes.map(initialsBadge).join('')||' Like'),'votePic:'+k,'tab '+(votes.includes(actor)?'sel':''))+(canArt(s)?btn(picked?'✓ Chosen':'Choose','choosePic:'+k,'tab '+(picked?'sel':'')):picked?'<b>Chosen</b>':'')+'</div></div>'
}
async function voteImage(key,choose){
 const [mid,num]=key.split('|'),m=db.messages.find(a=>a.id===mid),s=m&&stageOf(m),f=(m?.photos||[m?.media])[num];if(!s||!f||busy)return;
 const parent=tget(s.parent),picked=new Set(s.chosenPics||[s.chosenPic].filter(Boolean));
 if(choose&&(!canArt(s)||parent.status==='Complete'||db.tasks.some(t=>t.parent===s.id&&t.status!=='Complete')))return note('Only a supervisor can choose art on an open task with no unfinished subtasks.');
 const was=picked.has(f.url);
 const done=await save(()=>{
 if(!choose){const votes=(m.picVotes||={})[num]||=[];if(votes.includes(actor))votes.splice(votes.indexOf(actor),1);else{votes.push(actor);}return}
 was?picked.delete(f.url):picked.add(f.url);s.chosenPics=[...picked];s.chosenPic=s.chosenPics.at(-1)||'';
 if(!was||parent.coverChoice===f.url)parent.coverChoice=s.chosenPic||'latest';
 if(picked.size){s.status='Complete';s.submitted||=today();s.approvedBy=s.finalizedBy=actor;s.finalAssignees=assigned(s);s.finalSupervisor=s.supervisor}
 else{s.status='In progress';for(const k of ['submitted','approvedBy','finalizedBy','finalAssignees'])delete s[k]}
 const next=artSteps(parent).find(a=>a.status!=='Complete');if(next)setStage(parent,next.stage,actor);
 },()=>{});
 if(!done)return;
 if(galleryState&&$('#compareWall')){paintViewer();return}
 for(const b of document.querySelectorAll('.variation [data-act="votePic:'+CSS.escape(key)+'"]')){const box=b.closest('.variation');box.outerHTML=variation(m,f,+num,box.firstElementChild.outerHTML)}
 refreshLive();
 for(const el of document.querySelectorAll('[data-stage-target]'))if(el.value===s.id&&choose)el.value=currentStage(parent)?.id||s.id;
 if(choose)note(picked.size?s.title+' complete · '+picked.size+' chosen':s.title+' reopened')
}
function openViewer(key,taskId){
 const origin=db.messages.find(m=>key?.startsWith(m.id+'|'));
 if(origin?.direct&&!origin.direct.includes(actor))return;
 const id=taskId||(!origin?.direct&&(stageOf(origin||{})?.parent||origin?.task));
 const source=id?taskMessages(id):db.messages.filter(m=>origin?.direct?m.direct?.includes(actor)&&m.direct.includes(origin.direct.find(n=>n!==actor)):!m.direct&&origin&&messageInChannel(m,channelOf(origin)));
 const files=galleryFiles(source).filter(x=>x.f.type.startsWith('image/'));if(!files.length)return note('No images yet');
 galleryState={files,at:Math.max(0,files.findIndex(x=>x.key===key)),mode:key?'Single':'Tiles',selected:[]};
 modal('Image review','<div class="reviewTools">'+['Single','Pair','Four','Tiles'].map(k=>btn(k,'compareMode:'+k,'tab')).join('')+symbolButton('Previous image','imageStep:-1','left')+'<span id="imageNo"></span>'+symbolButton('Next image','imageStep:1','right')+symbolButton('Full screen','fullImage','float')+'</div><div class="compareLayout"><div id="compareWall"></div><section id="photoReactions"></section></div>');
 paintViewer()
}
function paintViewer(){
 const g=galleryState,wall=$('#compareWall');if(!wall||!g)return;
 const {files,mode,at}=g,n=({Single:1,Pair:2,Four:4,Tiles:files.length})[mode],indices=Array.from(files.keys());
 const pageIndices=mode==='Tiles'?indices:n===1?[at]:[...new Set([at,...g.selected,...indices.slice(at),...indices])].slice(0,n);
 wall.className='compare'+mode;wall.innerHTML=pageIndices.map(i=>{
 const {m,f,key}=files[i],s=stageOf(m);
 return '<figure class="'+(i===at?'focusedPic':'')+'"><button data-act="imageFocus:'+i+'"><img src="'+E(f.url)+'" alt="'+E(f.filename||'Photo '+(i+1))+'"></button><figcaption>'+btn(g.selected.includes(i)?'✓ Compare':'+ Compare','pinImage:'+i,'tab')+E((s?.title||'')+' · '+m.by)+'</figcaption></figure>'
 }).join('');
 $('#imageNo').textContent=(at+1)+' / '+files.length;document.querySelectorAll('[data-act^="compareMode:"]').forEach(el=>el.classList.toggle('sel',el.dataset.act==='compareMode:'+mode));
 const item=files[at];item.m=db.messages.find(m=>m.id===item.m.id)||item.m;photoTalk(item);
 if(stageOf(item.m))$('#photoReactions').insertAdjacentHTML('afterbegin',variation(item.m,item.f,+item.key.split('|').pop(),''))
}
document.addEventListener('dragover',e=>{if(e.target.closest('.taskSurface,.taskFeed')&&Array.from(e.dataTransfer.types).includes('Files'))e.preventDefault()},true);
document.addEventListener('drop',async e=>{
 const host=e.target.closest('.taskSurface,.taskFeed');if(!host||!e.dataTransfer.files.length)return;
 const files=Array.from(e.dataTransfer.files);if(!files.every(f=>f.type.startsWith('image/')))return;
 e.preventDefault();e.stopImmediatePropagation();const t=tget(host.dataset.talk||current);if(!t)return;
 const target={...stageContext(t,host),postChannels:[...threadDestinations(t)]};
 try{const photos=[];for(const f of files)photos.push({...await uploadMedia(f),filename:f.name});await deliver({...msg(t.id,'','Progress',photos[0]),...target,photos});if(host.isConnected&&detailTab==='Gallery'&&host.matches('.taskSurface'))detail(t.id,'Gallery');note('Posted '+photos.length+' image(s) to '+t.title)}catch(err){note(err.message)}
},true);
function visibilityGrid(){
 if(actor!==boss)return;
 const access=[['teams','Teams'],['people','Profiles'],['projects','Projects']];
 modal('Score & profile visibility','<form class="form" id="visibilityForm"><p>Choose which scores each person can view within their existing responsibilities.</p><div class="officeBar"><select id="bulkTeam">'+departments().map(d=>option('d/'+d,d)).join('')+(db.subteams||[]).map(g=>option('t/'+g.id,teamLabel(g))).join('')+'</select>'+access.map(([k,n])=>'<button type="button" class="tab" data-bulk="'+k+'">'+n+'</button>').join('')+'</div><table class="accessGrid"><thead><tr><th>Member</th>'+access.map(([,n])=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+db.people.filter(n=>n!==boss).map(n=>'<tr><td>'+E(n)+'</td>'+access.map(([k,title])=>'<td><input type="checkbox" role="switch" aria-label="'+E(n+' '+title)+'" data-person="'+E(n)+'" data-rule="'+k+'" '+(db.scoreVisibility?.[n]?.[k]!==false?'checked':'')+'></td>').join('')+'</tr>').join('')+'</tbody></table><button class="primary">Save visibility</button></form>');
 const f=$('#visibilityForm');f.onclick=e=>{const k=e.target.dataset.bulk;if(!k)return;const s=$('#bulkTeam').value,names=s.startsWith('t/')?db.subteams.find(g=>g.id===s.slice(2)).members:staffAt(s.slice(2)),boxes=[...f.querySelectorAll('[data-rule="'+k+'"]')].filter(b=>names.includes(b.dataset.person)),on=boxes.some(b=>!b.checked);boxes.forEach(b=>b.checked=on)};
 f.onsubmit=async e=>{e.preventDefault();if(actor===boss&&await save(()=>{db.scoreVisibility||={};for(const b of f.querySelectorAll('[data-rule]'))(db.scoreVisibility[b.dataset.person]||={})[b.dataset.rule]=b.checked}))close()}
}
let budgetView='',budgetPath='';
function renderBudget(html,scope){
 if(qRoute){budgetPath=scope;return modal('Project budget · Local preview',html)}
 budgetView=html;budgetPath=scope;page='Budget';if(dialogBox.open)close();else render()
}
function budgetPage(){return head('Budget',btn('Request budget','requestBudget:'+budgetPath,'tab')+btn('Add expense','expense:'+budgetPath,'primary','plus'))+(ledgerKey&&budgetView?budgetView:('<section class="panel pad"><h3>Accounting</h3><p>Submit an expense or request funds. Unlock your budget to review submissions and labor costs.</p>'+btn('Unlock budget','budget:'+budgetPath,'primary')+'</section>'))}
async function studioViewAction(a,v){
 if(['channel','channelHome','actor','directPeople','comments','dm'].includes(a)||a==='nav'&&v!=='Team feed'){talkTask='';sideThread='';if(a==='channel')railTab='Channels'}
 if(a==='actor'){sheetFilter={};sheetSearch='';budgetView=budgetPath='';railTab='Channels'}
 switch(a){
 case 'layout':{const old=layout;if(old!==v)rememberChange({label:'switch to '+v,revert:()=>layout=localStorage.deskLayout=old});layout=localStorage.deskLayout=v;render();break}
 case 'requestBudget':addExpense(v,true);break;
 case 'declineRequest':await ledgerSave({op:'decline',id:v});break;
 case 'scheduleDay':scheduleChoice=v;$('.mySchedule').outerHTML=schedulePanel();break;
 case 'scheduleWeek':scheduleChoice=add(scheduleChoice,+v);scheduleStart=add(scheduleStart,+v);$('.mySchedule').outerHTML=schedulePanel();break;
 case 'sheetReset':sheetSearch=sheetOrder='';sheetFilter={};refreshSheet();break;
 case 'columns':columnsMenu(lastPress);break;
 case 'sortSheet':sheetReverse=sheetOrder===v&&!sheetReverse;sheetOrder=v;refreshSheet();break;
 case 'visibility':visibilityGrid();break;
 case 'recentTalk':talkTask=v;feedPanel='';feedHome=false;feedType='Updates';page='Team feed';railTab='Recent tasks';sideThread=activeThread='';if(dialogBox.open)close();else render();break;
 case 'railTab':railTab=v;render();break;
 case 'stageThread':if(page==='Team feed'&&!dialogBox.open&&$('#threadRail')){const rail=$('#threadRail'),s=tget(v);rail.hidden=false;sideThread='';rail.innerHTML='<div class="sectionhead"><h3>'+E(s.title)+'</h3>'+btn('Close','sideClose','tab')+'</div><div id="stageLog" class="messageLog" data-stepid="'+E(v)+'">'+chatHistory(taskMessages(v),false)+'</div>'+composer('stageForm','Reply to '+s.title,true);bindComposer($('#stageForm'),()=>({task:s.parent,artStep:v,postChannels:threadDestinations(tget(s.parent))}),true);scrollEnd($('#stageLog'))}else detail(v,'Thread');break;
 case 'taskGallery':detail(v,'Gallery');break;
 case 'taskResources':detail(v,'Resources');break;
 case 'votePic':case 'choosePic':await voteImage(v,a==='choosePic');break;
 case 'gallerySlide':{const file=db.messages.find(x=>x.id===v.split('|')[0]);if(!(file?.photos||[file?.media])[+v.split('|')[1]]?.type?.startsWith('image/'))return false;openViewer(v);break}
 case 'reactPhoto':if(!$('#compareWall'))return false;{const [id,emoji]=v.split('|'),m=db.messages.find(m=>m.id===id);if(!m)return true;await save(()=>{const r=(m.reactions||={}),a=r[emoji]||[];r[emoji]=a.includes(actor)?a.filter(n=>n!==actor):a.concat(actor)},paintViewer)}break;
 case 'compareTask':openViewer('',v);break;
 case 'fullImage':if(document.fullscreenElement)await document.exitFullscreen();else{try{await dialogBox.requestFullscreen()}catch{dialogBox.classList.toggle('fullViewer')}}break;
 case 'compareMode':galleryState.mode=v;if(galleryState.selected.length)galleryState.at=galleryState.selected[0];paintViewer();break;
 case 'imageStep':galleryState.at=(galleryState.at+Number(v)+galleryState.files.length)%galleryState.files.length;paintViewer();break;
 case 'imageFocus':if(galleryState.mode==='Single'){galleryState.at=(galleryState.at+1)%galleryState.files.length;paintViewer();break;}if(galleryState.at===+v)galleryState.mode='Single';galleryState.at=+v;paintViewer();break;
 case 'pinImage':{const list=galleryState.selected;if(list.includes(+v))list.splice(list.indexOf(+v),1);else if(list.length<4)list.push(+v);else return note('Choose up to four images');paintViewer();break}
 default:return false
 }return true
}
function teamCalendar(el,items){
 const groups=(db.subteams||[]).filter(g=>g.dept===openDept||g.dept===selectedProject);
 if(groups.length){el.insertAdjacentHTML('beforebegin','<select class="calTeam" aria-label="Team calendar">'+option('','All teams')+groups.map(g=>option(g.id,teamLabel(g))).join('')+'</select>');el.previousElementSibling.onchange=e=>{const g=groups.find(g=>g.id===e.target.value);mountGlance(el,g?items.filter(t=>t.subteamId===g.id||!t.subteamId&&assigned(t).some(n=>g.members.includes(n))):items,today())}}
 mountGlance(el,items,today())
}
function galleryLabels(ms){
 let html=galleryTools();for(const type of ['High-res','Project file']){const files=ms.filter(m=>(m.uploadKind||m.text)===type&&m.media).flatMap(m=>m.photos||[m.media]);if(files.length)html=html.replace(type+'<input',type+' <span class="uploadDot" title="'+files.length+' uploaded">● '+files.length+'</span><input')}
 return html
}
document.addEventListener('cancel',e=>{if(e.target.matches('input[type=file]'))e.stopImmediatePropagation()},true);
