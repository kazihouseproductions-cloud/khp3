const customFields={status:'Status',dates:'Dates',project:'Project',dept:'Department',people:'Assignees',supervisor:'Supervisor',messages:'Messages',progress:'Completion',duration:'Duration',stage:'Stage'};
const customFlags=area=>Object.assign(Object.fromEntries(Object.keys(customFields).map(k=>[k,true])),JSON.parse(localStorage.getItem(detailKey(area)+'.fields')||'{}'));
const imageSize=area=>Math.max(32,Math.min(100,Number(localStorage.getItem(detailKey(area)+'.size'))||62));
function customMeta(t,area){const f=customFlags(area);return '<small class="rowMeta">'+(f.project?'<span style="color:'+col(t)+'">'+E(proj(t))+'</span>':'')+(f.dept?deptChips(t):'')+(f.people?assigned(t).map(initialsBadge).join(''):'')+(f.supervisor&&t.supervisor?' Sup. '+initialsBadge(t.supervisor):'')+'</small>'}
function displaySettings(area,anchor){
 const level=viewLevel(area),flag=customFlags(area),visual=localStorage.getItem(visualKey(area))==='on';
 const p=pop(anchor,'Task view',['Simple','Medium','Full','Custom'].map((n,i)=>'<button class="modeRow" data-mode="'+n+'" aria-pressed="'+(n===level)+'"><b>'+n+'</b><small>'+['Task and dates','Context and task','All task details','Choose your fields'][i]+'</small></button>').join('')+(level==='Custom'?'<fieldset class="customFields">'+Object.entries(customFields).map(([k,n])=>'<label><input type="checkbox" data-field="'+k+'" '+(flag[k]?'checked':'')+'>'+n+'</label>').join('')+'</fieldset>':'')+'<label class="visualChoice">'+gallerySymbol()+' Images<input data-img type="checkbox" '+(visual?'checked':'')+'></label>'+(visual?'<label class="visualChoice">Image size<input data-size type="range" min="32" max="100" value="'+imageSize(area)+'"></label>':''));
 function apply(keep){p.remove();const dash=anchor?.closest('.dashSide35');if(dash){dash.outerHTML=dashboard35(dash.dataset.dashName,dash.dataset.dashMonth,true);if(keep)displaySettings(area,dialogBox.querySelector('.dashSide35 .eyeButton'));return}if(dialogBox.open&&current)detail(current,detailTab);else render();if(keep)displaySettings(area,document.querySelector('[data-act="taskView:'+CSS.escape(area)+'"]'))}
 p.onclick=e=>{const n=e.target.closest('[data-mode]')?.dataset.mode;if(n){const k=detailKey(area),before=localStorage.getItem(k);rememberChange({revert:()=>before?localStorage.setItem(k,before):localStorage.removeItem(k)});localStorage.setItem(detailKey(area),n);apply(n==='Custom')}};
 p.onchange=e=>{const el=e.target;if(el.hasAttribute('data-img'))localStorage.setItem(visualKey(area),el.checked?'on':'off');else if(el.dataset.field){flag[el.dataset.field]=el.checked;localStorage.setItem(detailKey(area)+'.fields',JSON.stringify(flag))}else if(el.hasAttribute('data-size'))localStorage.setItem(detailKey(area)+'.size',el.value);else return;apply(true)}
}
function treeRows(items,area,universe=items){
 if(area==='My tasks'&&filter==='All tasks'){const roots=new Set(items.map(t=>t.id));universe=db.tasks.filter(t=>t.parent&&(roots.has(t.id)||items.some(p=>desc(t,p.id))));items=items.filter(t=>!items.some(p=>p!==t&&desc(t,p.id)))}
 const ids=new Set(items.map(t=>t.id)),children=new Map();
 for(const t of universe){if(!children.has(t.parent))children.set(t.parent,[]);children.get(t.parent).push(t)}
 return items.filter(t=>!ids.has(t.parent)).map(t=>projectBranch(t,children,0,area)).join('')
}
const assignShortcut=(t,label)=>'<button type="button" class="assignShortcut" aria-label="'+E(label)+'" data-assignment="'+E(t.id)+'"><span class="missingMobile">'+I('team')+'?</span><span class="missingDesktop">'+E(label)+'</span>'+'</button>';
function inlineAssignment(el,t){
 if(!canPlan(t))return note('Your supervisor manages this assignment.');
 const p=pop(el,'Assign people','<label>Assign department<select data-assign-group>'+option('','People only')+routingDepartments(t.subteamId?'team/'+t.subteamId:t.assignedDept)+'</select></label><input type="search" placeholder="Search people" aria-label="Search people">'+db.people.map(n=>'<label class="filterItem"><input type="checkbox" value="'+E(n)+'" '+(assigned(t).includes(n)?'checked':'')+'>'+E(n)+'</label>').join(''));
 p.querySelector('[type=search]').oninput=e=>p.querySelectorAll('label').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
 p.onchange=async e=>{if(e.target.hasAttribute('data-assign-group')){const value=e.target.value;await save(()=>{const previous=assigned(t),team=routeTeam(value);t.subteamId=team?.id||'';t.assignedDept=team?'':value;if(value){t.team=routeDepartment(value);t.departments=[t.team]}t.owner='';t.assignees=[];assignmentAlerts(t,previous)});p.remove();return}if(e.target.type!=='checkbox')return;const previous=assigned(t),names=[...p.querySelectorAll('input[type=checkbox]:checked')].map(x=>x.value);await save(()=>{t.subteamId='';t.assignedDept='';t.assignees=names;t.owner=names[0]||'';if(!taskDepts(t).length&&names.length)t.team=departments().find(d=>teamMembers(d).includes(t.owner))||'';assignmentAlerts(t,previous);db.messages.push(msg(t.id,'Updated assignees','Planning'))});p.remove()}
}
let calendarBoard=null,boardFilter='Immediate',sideThread='',boardOverlay=new Set();
function boardTaskList(items,p,directory=''){
 const mode=directory?(directoryViews.get(directory)||'Immediate'):boardFilter;
 const choices=['Immediate','Completed','All tasks','Project'];
 const list=items.filter(t=>mode==='Completed'?deliveryState(t):mode==='Immediate'?urgentWork(t):true).sort(allTaskOrder);
 const groups=mode==='Project'?[...new Set(list.map(proj))]:mode==='Completed'?['In review','Approved','Finalized']:[''];
 const tabs=choices.filter(n=>!p||n!=='Project').map(n=>btn(n,directory?'rosterView:'+encodeURIComponent(directory)+'|'+n:'boardFilter:'+n,'tab '+(mode===n?'sel':''))).join('');
 return '<div class="tabs boardFilters">'+tabs+viewEye('Projects')+'</div>'+groups.map(g=>{
  const ts=list.filter(t=>!g||(mode==='Project'?proj(t):deliveryState(t))===g);
  return ts.length?(g?'<h4>'+E(g)+'</h4>':'')+treeRows(ts,'Projects'):''
 }).join('')+(!list.length?'<small>No matching tasks.</small>':'')
}
function deptScoreVisible(d){return scopeAllowed('teams')&&(actor===boss||leadFor(d)===actor||db.departmentProfiles?.[d]?.showScore!==false&&visibleTeams().includes(d))}
function boardSettings(){
 const p=tget(selectedProject),d=openDept,profile=db.departmentProfiles?.[d]||{};if(!(p?canPlan(p):actor===boss||leadFor(d)===actor))return;
 modal(p?'Project settings':'Department settings','<form class="form" id="boardIdentity"><label>Name<input name="title" required value="'+E(p?.title||d)+'" '+(!p&&actor!==boss?'readonly':'')+'></label><div class="two"><label>Symbol<input name="symbol" list="studioSymbols" maxlength="12" value="'+E(p?p.symbol||'📁':deptSymbol(d))+'"></label><label>Color<input type="color" name="shade" value="'+(p?col(p):depColor(d))+'"></label></div><label>Description<textarea name="description">'+E(p?p.caption:profile.description)+'</textarea></label><div class="coverSettings"><label>Cover image<input type="file" name="image" accept="image/*"></label>'+(p?btn(p.archived?'Restore project':'Archive project','archiveProject:'+p.id,'tab'):'')+'</div>'+(!p?'<label>Department code<input name="code" maxlength="8" value="'+E(deptInitials(d))+'"></label>':'')+(!p?'<label><input type="checkbox" name="score" '+(profile.showScore!==false?'checked':'')+'>Show delivery score to the team</label>':'')+'<button class="primary">Save</button></form>'+(p?(actor===boss?btn('Delete project','deleteProject:'+p.id,'tab'):''):teamEditorLink(d)));
 const f=$('#boardIdentity');f.onsubmit=async e=>{e.preventDefault();const title=f.elements.namedItem('title').value.trim();if(!title)return;if(!p&&title!==d&&departments().includes(title))return note('Choose a different department name');try{const cover=f.image.files[0]?await uploadMedia(f.image.files[0]):null;if(await save(()=>{if(p){Object.assign(p,{title,symbol:f.symbol.value,color:f.shade.value,caption:f.description.value});if(cover)p.profilePhoto=cover}else{if(title!==d)renameBoardDept(d,title);(db.departmentProfiles||={})[title]={...profile,description:f.description.value,showScore:f.score.checked,...(cover?{cover}:{})};(db.departmentColors||={})[title]=f.shade.value;(db.departmentSymbols||={})[title]=f.symbol.value;(db.departmentInitials||={})[title]=f.code.value.trim();openDept=title}}))close()}catch(err){note(err.message)}}
}
function renameBoardDept(old,name){
 for(const key of ['leads','teams','departmentProfiles','departmentColors','departmentInitials','departmentSymbols','departmentResources']){const map=db[key];if(map&&Object.hasOwn(map,old)){map[name]=map[old];delete map[old]}}
 for(const t of db.tasks){if(t.team===old)t.team=name;if(t.divisions)t.divisions=t.divisions.map(s=>s===old?name:s);if(t.departments)t.departments=t.departments.map(s=>s===old?name:s)}
 for(const m of db.messages){if(m.channel===old)m.channel=name;if(m.sharedChannels)m.sharedChannels=m.sharedChannels.map(s=>s===old?name:s)}
 for(const team of db.subteams||[])if(team.dept===old)team.dept=name;for(const t of db.tasks)if(t.assignedDept===old)t.assignedDept=name;
 for(const rule of db.boardRules||[]){if(rule.source===old)rule.source=name;if(rule.target===old)rule.target=name}
 for(const set of [personalDeptFilter,excludedTaskDepts,boardOverlay,...Object.values(hiddenDepts)])if(set.delete(old))set.add(name);
 if(feedTeam===old)feedTeam=name;
}
function deptResources(d){return (db.departmentResources?.[d]||[]).map(r=>'<a class="resourceItem" href="'+E(safeResource(r.url))+'" target="_blank" rel="noopener">'+I('link')+E(r.title)+'</a>').join('')}
function deptResource(){
 const d=openDept;if(!d)return;modal('Add resource','<form class="form" id="departmentResource"><label>Name<input name="label" required></label><label>Link<input name="url" type="url"></label><label>Document<input name="file" type="file"></label><button class="primary">Add resource</button></form>');
 const f=$('#departmentResource');f.onsubmit=async e=>{e.preventDefault();const file=f.file.files[0],link=f.url.value.trim();if(!!file===!!link)return note('Choose a document or enter a link');try{const url=file?(await uploadMedia(file)).url:safeResource(link);if(!url)return note('Enter a valid link');if(await save(()=>{(((db.departmentResources||={})[d])||=[]).push({title:f.label.value.trim(),url,by:actor})}))close()}catch(err){note(err.message)}}
}
function messageInChannel(m,channel){
 if(m.direct)return false;if(m.postChannels)return m.postChannels.includes(channel)||m.sharedChannels?.includes(channel);const cfg=db.channelSettings?.[channel],origin=channelOf(m);
 if(m.sharedChannels?.includes(channel))return true;
 if(m.channel||m.board||!m.task)return origin===channel||!!cfg?.dept&&origin===cfg.dept;
 if(cfg&&Object.hasOwn(cfg,'dept')&&departments().includes(channel))return !!cfg.dept&&origin===cfg.dept;
 return origin===channel||!!cfg?.dept&&origin===cfg.dept
}
function routeMessage(m){
 if(m.direct)return;const reply=m.reply&&db.messages.find(x=>x.id===m.reply);if(!m.postChannels&&reply?.postChannels)m.postChannels=reply.postChannels.slice();if(m.postChannels&&!m.postChannels.length)return;const source=channelOf(m),words=(m.text||'').toLowerCase(),parent=m.reply&&db.messages.find(x=>x.id===m.reply),targets=new Set(parent?.sharedChannels||[]);
 const project=m.task&&tget(m.task)&&root(tget(m.task));
 for(const rule of db.boardRules||[])if((rule.source===source||project&&!project.inboxFor&&rule.source===boardChannelName(project))&&(!rule.word||words.includes(rule.word.toLowerCase())))targets.add(rule.target);
 for(const d of departments())if(words.includes('#'+d.toLowerCase())||words.includes('@'+d.toLowerCase()))targets.add(d);
 const cfg=db.channelSettings?.[source];if(cfg?.target&&(!cfg.word||words.includes(cfg.word.toLowerCase())))targets.add(cfg.target);
 targets.delete(source);if(targets.size)m.sharedChannels=[...targets]
}
function boardRouting(p,d){const source=p?boardChannelName(p):d,rules=(db.boardRules||[]).filter(r=>r.source===source||r.target===source);
 return '<details class="boardRouting"><summary>Channel rules</summary>'+rules.map(r=>'<p>'+E(channelLabel(r.source))+' → '+E(channelLabel(r.target))+(r.word?' · '+E(r.word):'')+((actor===boss||p&&canPlan(p)||!p&&leadFor(d)===actor)&&r.source===source?btn('Remove','removeRule:'+r.id,'textbtn'):'')+'</p>').join('')+((p?canPlan(p):leadFor(d)===actor||actor===boss)?btn('Add rule','newRule','tab'):'')+'</details>'}
function newRule(){const p=tget(selectedProject),source=p?boardChannelName(p):openDept;if(!(p?canPlan(p):leadFor(openDept)===actor||actor===boss))return;
 modal('Share board messages','<form class="form" id="boardRule"><label>From<b>'+E(source)+'</b></label><label>Send to<select name="target">'+channelNames().filter(c=>c!==source).map(c=>option(c,channelLabel(c))).join('')+'</select></label><label>When the message contains<input name="word" placeholder="Leave blank for every message"></label><button class="primary">Add rule</button></form>');const f=$('#boardRule');f.onsubmit=async e=>{e.preventDefault();const target=f.elements.namedItem('target').value,word=f.word.value.trim();if(await save(()=>{(db.boardRules||=[]).push({source,target,word,id:uid()})}))close()}
}
function messagesWorkspace(){
 if(!matchMedia('(min-width:960px)').matches)return feed();
 return '<div class="messagesDesk"><section class="messageRail"><div class="railHeading"><h2>Messages</h2><button data-act="toggleMessages" aria-label="Collapse channels">'+I('rail')+'</button></div>'+btn('Direct messages','directPeople','navitem','chat')+btn('Activity','comments','navitem','bell')+railContents()+'<i class="railGrip" title="Resize channels"></i></section>'+feed()+'<section id="threadRail" hidden></section></div>'
}
function openSideThread(parent){
 const el=$('#threadRail');if(!el)return;sideThread=activeThread=parent.id;current=parent.task||'';el.hidden=false;el.innerHTML='<div class="sectionhead"><h3>Thread</h3>'+btn('Close','sideClose','tab')+'</div><div id="replyLog" class="messageLog">'+chatHistory(threadItems(parent.id),false,false)+'</div>'+composer('replyBox','Add a reply',true);bindComposer($('#replyBox'),()=>({task:parent.task||'',reply:parent.id,to:parent.by,channel:channelOf(parent),...(parent.direct?{direct:parent.direct}:{})}));markRead(threadItems(parent.id));scrollEnd($('#replyLog'));$('#replyBox').elements.body.focus({preventScroll:true})
}
function bindRevisionLayout(){
 const el=$('#view');el.classList.toggle('studioScope',page==='Calendar'&&scope==='Studio'||page==='My tasks'&&projectScope==='Studio');
 bindModuleDrag();
}
async function deskRevisionAction(a,v){
 if(await studioToolsAction(a,v))return true;
 if(a==='plainReturn'){const t=tget(v);if(!t||t.supervisor!==actor||!['Submitted','Approved'].includes(t.status))return true;if(await save(()=>{t.status='In progress';for(const k of ['approvedBy','submittedBy','submitted','deliveryDue'])delete t[k];db.messages.push(msg(t.id,'Returned to work','Status'))}))close()}
 else if(a==='boardFilter'){boardFilter=v;render()}
 else if(a==='boardSettings')boardSettings();
 else if(a==='deptResource')deptResource();
 else if(a==='newRule')newRule();
 else if(a==='removeRule'){const p=tget(selectedProject),src=p?boardChannelName(p):openDept;if((p?canPlan(p):actor===boss||leadFor(openDept)===actor))await save(()=>{db.boardRules=(db.boardRules||[]).filter(r=>r.id!==v||r.source!==src)})}
 else if(a==='sideClose'){sideThread=activeThread='';$('#threadRail').hidden=true;$('#threadRail').replaceChildren()}
 else if(a==='boardFullCal'){const d=openDept,id=selectedProject;page='Calendar';calendarBoard={d,id,actor};scope=staffRole(actor)==='Worker'?'Board':'Studio';const set=hiddenDepts[scope==='Mine'?'mine':'calendar'];set.clear();calHiddenProjects.clear();hiddenCalendars.clear();if(d)selectDept(set,d);else db.tasks.filter(t=>!t.parent&&t.id!==id).forEach(t=>calHiddenProjects.add(t.id));render();document.querySelector('.viewFilters')?.animate?.([{background:'#dcebd3'},{background:'transparent'}],{duration:900});note('Showing '+(d||tget(id)?.title)+' only')}
 else if(a==='overlayDept'){const b=$('[data-act=overlayDept]'),p=pop(b,'Calendar departments',departments().map(d=>'<label class="filterItem"><input type="checkbox" value="'+E(d)+'" '+(d===openDept||boardOverlay.has(d)?'checked':'')+' '+(d===openDept?'disabled':'')+'>'+E(d)+'</label>').join(''));p.onchange=e=>{e.target.checked?boardOverlay.add(e.target.value):boardOverlay.delete(e.target.value);p.remove();render()}}
 else {if(['workspaceProject','deptSpace','projectPlan','directoryMode'].includes(a)){boardOverlay.clear();boardFilter='Immediate'}if(['channel','channelHome','directPeople','comments','nav','actor','dm'].includes(a))sideThread='';return false}return true
}
document.addEventListener('click',e=>{const a=e.target.closest('[data-assignment],[data-inline-date]');if(!a)return;e.preventDefault();e.stopImmediatePropagation();const t=tget(a.dataset.assignment||a.dataset.inlineDate);if(a.dataset.assignment)inlineAssignment(a,t);else{const tmp=document.createElement('div');tmp.innerHTML=inlineFact(t,'Due date',fmt(t.due));const panel=pop(a,'Schedule',tmp.querySelector('form').outerHTML);miniCalendar(panel,panel.querySelectorAll('input[type=date]'),'start')}},true);
function weeklyRow(t,d){
 const edge=k=>'<span class="barEdge" role="presentation" data-edge="'+k+'"></span>';
 return '<div class="agenda weeklyTask" data-task="'+E(t.id)+'" data-anchor="'+d+'">'+(canPlan(t)&&t.start===d?edge('start'):'')+row(t,'Calendar')+(canPlan(t)&&t.due===d?edge('due'):'')+'</div>'
}
document.addEventListener('contextmenu',e=>{const cell=e.target.closest('.monthDate,.calrow');if(page!=='Calendar'||!cell||e.target.closest('.durationBar,.weeklyTask'))return;e.preventDefault();chosen=cell.dataset.date;quickAdd(cell,chosen)});

function deskThreadTask(t){
 const rail=$('#threadRail')
 current=t.id
 rail.innerHTML='<div class="sectionhead">'+btn('‹ Back','railReturn:'+sideThread,'tab')+btn('Close','sideClose','tab')+'</div><div class="messageLog" id="replyLog"><section class="dsTask"><h3>'+E(t.title)+'</h3>'+statusControl(t,true)+stageChip(t.stage)+'<p>'+E(t.caption||'')+'</p><small>'+E([t.team,t.owner,t.due&&fmt(t.due)].filter(Boolean).join(' · '))+'</small>'+qOrigin(t)+cover(t)+'</section>'+chatHistory(taskMessages(t.id).filter(humanMessage),false,false)+'</div>'+composer('deskRailForm','Reply to task',true)
 bindComposer($('#deskRailForm'),()=>({task:t.id,postChannels:threadDestinations(t)}),true)
}
