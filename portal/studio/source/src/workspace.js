let selectedProject='',projectPanel='Tasks',peopleGrouping='Projects',workPeriod='Current';
const excludedTaskDepts=new Set();
const planningNeeded=t=>!!t.parent&&work(t)&&(!assigned(t).length||!t.due);
const planningMark=()=>'';
const taskDepartments=()=>[...new Set([...departments(),...db.tasks.flatMap(taskDepts)])].filter(d=>!db.deleted49?.includes(d)).sort().concat('');
const studioTasks=()=>db.tasks.filter(t=>t.parent&&matchesSetDept(t,excludedTaskDepts));
const myReview=t=>t.supervisor===actor&&(t.status==='Submitted'||t.status==='Approved'&&t.allowFinalize);
const myFinal=t=>actor===boss&&t.status==='Approved'&&!t.allowFinalize;
function selectDept(set,value){
 set.clear();if(value==='*')return;
 for(const d of [...taskDepartments(),...(db.subteams||[]).map(s=>'team/'+s.id)])if(d!==value)set.add(d)
}
function departmentButtons(){
 const buttons=[['*','All'],...taskDepartments().filter(d=>d&&!hidden42().includes(d)).map(d=>[d,d]),['~','Clear all']];
 return buttons.map(([key,label])=>{const active=key==='*'?!excludedTaskDepts.size:key==='~'?taskDepartments().every(d=>excludedTaskDepts.has(d)):!excludedTaskDepts.has(key);return '<button type="button" class="deptOption" title="'+E(label)+'" data-act="taskDept:'+E(key)+'" aria-pressed="'+active+'">'+(key!=='*'&&key!=='~'?'<i style="background:'+depColor(key)+'"></i>':'')+E(label)+'</button>'}).join('')
}
function taskScopeBar(){
 const studio=projectScope==='Studio';return '<div class="taskScope">'+btn('Mine','taskScope:Mine','tab '+(!studio?'sel':''))+btn(studio&&studioExpanded?'Studio ▴':'Studio ▾','taskScope:Studio','tab '+(studio?'sel':''))+(studio&&studioExpanded?scopePicker('Tasks','Dept')+scopePicker('Tasks','Projects')+btn('Save default','qsDefault42','textbtn')+btn('Reset','resetScope:Tasks','textbtn'):'')+'</div>'
}
function scopedHome(){
 const studio=projectScope==='Studio',all=(studio?studioTasks():db.tasks.filter(t=>t.parent&&(worksOn(t)||t.stageOwner===actor||myReview(t)||myFinal(t)||t.creator===actor&&!assigned(t).length))).sort(order);
 const groups=new Map();
 const candidates=filter==='Sent'?db.tasks.filter(t=>t.parent&&t.creator===actor):all;
 for(const t of candidates.filter(t=>!root(t).archived&&(!studio||!taskHiddenProjects.has(root(t).id)&&matchesSetDept(t,excludedTaskDepts))).sort(filter==='All tasks'?allTaskOrder:order)){
  if(filter==='Immediate'&&!urgentWork(t)&&!planningNeeded(t)&&!(work(t)&&st(t)==='In progress'))continue;
  if(filter==='Completed'&&!deliveryState(t))continue;
  const state=filter==='Completed'?deliveryState(t):filter==='All tasks'?'Tasks':filter==='Project'?proj(t):t.status==='Complete'?'Finalized':myFinal(t)?'Needs final sign-off':myReview(t)?'Needs my review':planningNeeded(t)?'To plan':statusName(t);
  const keys=filter==='Team'?[taskGroup(t)]:filter==='Department'?(taskDepts(t).length?taskDepts(t).filter(d=>!studio||!excludedTaskDepts.has(d)):['Other tasks']):[state];
  for(const k of keys){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)}
 }
 const sequence=['Needs final sign-off','Needs my review','Needs revision','In progress','Assigned','To plan','In review','Approved','Finalized'];
 const names=Array.from(groups.keys()).sort((a,b)=>['Project','Department','Team'].includes(filter)?a.localeCompare(b):sequence.indexOf(a)-sequence.indexOf(b));
 const symbols={'Needs final sign-off':'thumb','Needs my review':'check','Needs revision':'revert','In progress':'circle',Unplanned:'circle','To plan':'diamond',Assigned:'circle','In review':'check',Approved:'thumb',Finalized:'star'};
 const sections=layout==='Sheet'?taskSheet(groups):layout==='Cards'&&groups.size?taskLanes(groups):names.map(k=>['Project','Department','Team'].includes(filter)?groupPanel(k,groups.get(k)):grp(k,groups.get(k),symbols[k]||'tasks',k==='Needs revision')).join('');
 const count=(studio?db.tasks.filter(t=>t.parent):all).filter(t=>work(t)&&!root(t).archived).length;
 return '<div class="cols cleanHome '+(layout!=='List'?'boardMode':'')+'"><div><div class="sectionhead"><div><h1>My tasks</h1><strong class="activeCount">'+count+' active '+(count===1?'task':'tasks')+'</strong></div>'+btn('New task','new','primary smallNew','plus')+'</div><div class="scopeRow">'+taskScopeBar()+layoutTools()+'</div><div class="tabs">'+['Immediate','Sent','Completed','All tasks','Project','Department'].map(k=>btn(k,'filter:'+k,'tab '+(k===filter?'sel':''))).join('')+(filter==='All tasks'?sortSelect():'')+'</div>'+(sections||'<div class="panel empty">No matching tasks.</div>')+'</div><div class="rail">'+(layout!=='List'?'':schedulePanel()+scoreCard(false))+'</div></div>'
}
function visibleProjects(){return db.tasks.filter(t=>!t.parent&&!t.inboxFor&&(t.projectMembers?.includes(actor)||canPlan(t)||worksOn(t)||db.tasks.some(c=>c.parent&&desc(c,t.id)&&(worksOn(c)||c.supervisor===actor||c.creator===actor))))}
function projectTasks(t){return db.tasks.filter(c=>c!==t&&desc(c,t.id)).sort(order)}
const expandedProjectTasks=new Set();
function projectBranch(t,children,depth=0,area='Projects'){
 const list=children.get(t.id)||[],expanded=!expandedProjectTasks.has(t.id);
 const toggle=list.length?'<button type="button" class="branchToggle" data-act="branch:'+E(t.id)+'" aria-label="'+(expanded?'Collapse':'Expand')+' tasks in '+E(t.title)+'" aria-expanded="'+expanded+'">'+I('right')+'</button>':'';
 const percent=list.length?'<small class="branchPercent" title="Tasks complete">'+completion(t)+'% complete</small>':'';
 return '<div class="projectBranch '+(depth?'childBranch':'')+'" style="--depth:'+depth+'"><div class="branchRow">'+toggle+row(t,area,!depth)+'</div></div>'+(expanded?list.map(c=>projectBranch(c,children,depth+1,area)).join(''):'')
}
const boardChannelName=t=>'Project · '+t.title+(db.tasks.some(other=>other!==t&&!other.parent&&other.title===t.title)?' ('+t.id+')':'');
function boardHistory(id){
 const items=db.messages.filter(m=>!m.direct&&!m.reply&&(m.task===id||messageInChannel(m,boardChannelName(tget(id))))&&humanMessage(m));return chatHistory(items,false)
}
function bindProjectBoard(){
 const id=selectedProject,form=$('#boardComposer'),key=actor+'|project|'+id,text=form.elements.body;
 const draft=channelDrafts.get(key);if(draft){text.value=draft.text;form.dataset.ref=draft.ref||''}
 const remember=()=>channelDrafts.set(key,{text:text.value,ref:form.dataset.ref||''});text.oninput=remember;bindComposer(form,()=>({task:id,board:id}),true,remember);scrollEnd($('#boardLog'))
}
function projectWorkspace(){
 const projects=listedProjects(),p=projects.find(t=>t.id===selectedProject);
 const cards=projects.map(t=>{const tasks=projectTasks(t),count=tasks.filter(planningNeeded).length;
 return '<article class="projectTile" style="--accent:'+col(t)+'"><button class="projectSelect" data-act="workspaceProject:'+E(t.id)+'">'+coverThumb(t,'Projects')+'<strong>'+E(t.title)+'</strong>'+completionLine(t)+'</button><div>'+btn(tasks.length+(tasks.length===1?' task':' tasks'),'projectList:'+t.id,'textbtn')+(count?btn(planningMark(count)+count+' to plan','projectPlan:'+t.id,'textbtn'):'')+'</div></article>'}).join('');
 if(!p)return head('Projects','<div class="projectActions52">'+btn('New project','newproject','primary','plus')+'<button class="gear43 large49" title="Project settings" aria-label="Project settings" data-act="qsProjects46">⚙</button></div>')+'<div class="workspaceCards">'+(cards||'<p class="empty">No projects yet.</p>')+'</div>';
 const tasks=projectTasks(p),unplanned=tasks.filter(planningNeeded),done=tasks.filter(t=>t.status==='Complete').length;
 let content='';
 if(projectPanel==='Tasks'||projectPanel==='To plan'){
 const children=new Map();for(const t of tasks){if(!children.has(t.parent))children.set(t.parent,[]);children.get(t.parent).push(t)}
 const items=projectPanel==='Tasks'?(children.get(p.id)||[]):unplanned;
 const stateOrder=['Needs revision','In progress','In review','Assigned','To plan','Approved','Complete'];
 const states=[...new Set(items.map(t=>planningNeeded(t)?'To plan':statusName(t)))].sort((a,b)=>stateOrder.indexOf(a)-stateOrder.indexOf(b));
 content=states.map(s=>'<section class="panel"><div class="group" data-group="'+E(s)+'"><b>'+E(s)+'</b><span>'+items.filter(t=>(planningNeeded(t)?'To plan':statusName(t))===s).length+'</span></div>'+items.filter(t=>(planningNeeded(t)?'To plan':statusName(t))===s).map(t=>projectPanel==='Tasks'?projectBranch(t,children):row(t,true)).join('')+'</section>').join('')||'<p class="empty">'+(projectPanel==='Tasks'?'No tasks yet.':'All tasks have assignees and dates.')+'</p>'
 }else if(projectPanel==='Board')content='<div class="projectBoard"><h3># '+E(p.title)+'</h3><div id="boardLog" class="messageLog">'+boardHistory(p.id)+'</div>'+composer('boardComposer','Message #'+p.title,true)+'</div>';
 else if(projectPanel==='Resources')content=resources(p.id);
 else if(projectPanel==='Overview')content='<div class="projectFacts">'+[['Description',p.caption],['Assigned to',assigned(p).join(', ')],['Supervisor',p.supervisor],['Department',taskDepts(p).join(', ')],['Start date',fmt(p.start)],['Due date',fmt(p.due)]].map(([k,v])=>'<div><small>'+k+'</small>'+inlineFact(p,k,v)+'</div>').join('')+'</div>'+performanceBlock('project',p.id)+btn('Gallery','projectGallery:'+p.id,'outline','layers');
 return head('Projects',btn('All projects','projectIndex','tab','left'))+'<section class="projectWorkspace" style="--accent:'+col(p)+'"><div class="projectHeading"><div class="projectName">'+inlineFact(p,'Name',p.title)+'</div><small>'+done+' of '+tasks.length+' tasks complete</small>'+completionLine(p)+'</div><div class="workspaceTabs">'+['Tasks','To plan','Board','Overview','Resources'].map(k=>btn((k==='To plan'?planningMark(unplanned.length):'')+(k==='Board'?'# Board':k),'workspaceTab:'+k,'tab '+(k===projectPanel?'sel':''))).join('')+'</div><div class="workspaceBody">'+(['Tasks','To plan'].includes(projectPanel)?'<div class="workspaceTools">'+viewEye('Projects')+((canPlan(p)||worksOn(p))?btn('Add task','projectAdd:'+p.id,'light','plus'):'')+'</div>':'')+content+'</div></section>'
}
function supervisorWork(){
 const all=db.tasks.filter(t=>t.parent&&(manages(t)||taskDepts(t).some(d=>leadFor(d)===actor)));
 const byPeople=peopleGrouping==='People',values=t=>byPeople?assigned(t):peopleGrouping==='Projects'?[proj(t)]:taskDepts(t);
 const teams=departments().filter(d=>actor===boss||leadFor(d)===actor);
 const keys=[...new Set([...all.flatMap(values),...(byPeople?teams.flatMap(teamMembers):peopleGrouping==='Departments'?teams:[])])].sort(),items=all.filter(t=>workPeriod==='Completed'?t.status==='Complete':t.status!=='Complete').sort(order);
 return '<section class="panel pad"><div class="sectionhead"><h3>Team workload</h3>'+viewEye('Team')+'</div><div class="workSelectors">'+[ ['Group by','workGroup',['People','Departments','Projects'],peopleGrouping],['Show','workPeriod',['Current','Completed'],workPeriod] ].map(([label,id,choices,val])=>'<label>'+label+'<select data-work-select="'+id+'">'+opts(choices,val)+'</select></label>').join('')+'</div>'+keys.map(k=>{const list=items.filter(t=>values(t).includes(k));return '<details class="workRoster"><summary><span>'+E(k)+(byPeople?'<small>'+E(departments().filter(d=>teamMembers(d).includes(k)).join(', '))+'</small>':'')+'</span><small>'+list.length+' tasks</small></summary>'+treeRows(list,'Team')+(!list.length?'<p class="empty">No matching tasks.</p>':'')+'</details>'}).join('')+'</section>'
}
document.addEventListener('change',e=>{
 const key=e.target.dataset.workSelect;if(!key)return;if(key==='workGroup')peopleGrouping=e.target.value;else workPeriod=e.target.value;render()
});
function deptMenu(anchor){return pop(anchor,'Departments',departmentButtons())}
let libraryProject='';
function libraryWorkspace(){
 const choices=visibleProjects();if(libraryProject&&!choices.some(t=>t.id===libraryProject))libraryProject='';
 return head('Resources')+'<section class="panel pad"><div class="workSelectors"><label>Project<select id="libraryProject"><option value="">All projects</option>'+choices.map(t=>'<option value="'+E(t.id)+'" '+(libraryProject===t.id?'selected':'')+'>'+E(t.title)+'</option>').join('')+'</select></label></div>'+resources(libraryProject)+'</section>'
}
document.addEventListener('change',e=>{if(e.target.id==='libraryProject'){libraryProject=e.target.value;render()}});
