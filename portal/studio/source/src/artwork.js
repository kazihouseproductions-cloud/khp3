let lastPress,layout=localStorage.deskLayout||'List';
document.addEventListener('click',e=>{lastPress=e.target.closest('button')},true);
const isArt=t=>t&&!t.stageStep&&(t.taskType==='Art'||t.stage?.startsWith('Art / '));
const artSteps=t=>db.tasks.filter(s=>s.parent===t.id&&s.stageStep);
function makeSteps(t){
 if(!isArt(t))return;const existing=artSteps(t);
 for(const title of [...new Set([...typeStages.Art.slice(0,4),t.stage?.split(' / ')[1]].filter(Boolean))]){if(existing.some(s=>s.stage==='Art / '+title))continue;
 const s={...t,id:uid(),title,parent:t.id,stageStep:true,stage:'Art / '+title,hours:0,seconds:0,caption:'',status:'In progress',profilePhoto:null,coverChoice:'latest'};
 for(const key of ['submitted','deliveryDue','approvedBy','finalizedBy','stageHistory','stageRequests'])delete s[key];
 db.tasks.push(s)}
}
function episodeFields(t){
 return '<details class="episodeFields"><summary>Video details</summary><div class="two">'+[['season'],['episode'],['scene'],['shot']].map(([k,n])=>'<label>'+k[0].toUpperCase()+k.slice(1)+(n?'<select name="'+k+'">'+option('','None')+Array.from({length:n},(_,i)=>option(String(i+1),(k==='season'?'S':'E')+(i+1),t[k])).join('')+'</select>':'<input name="'+k+'" maxlength="24" value="'+E(t[k])+'">')+'</label>').join('')+'</div></details>'
}
function episodeValues(f){return Object.fromEntries(['season','episode','scene','shot','level'].filter(k=>f.elements[k]).map(k=>[k,f.elements[k].value]))}
function typeButtons(mode=''){return '<div class="typeStrip">'+[...new Set(['General',...Object.keys(typeStages).filter(x=>x!=='Costume'),...(db.customStages||[]).map(x=>x[0]),...(mode?[mode]:[])])].map(n=>'<button type="button" data-type="'+E(n)+'" class="tab '+(n===(mode||'General')?'sel':'')+'">'+E(n)+'</button>').join('')+'<button type="button" data-type="+" class="tab">+ Type</button></div>'}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-type]');if(!b?.closest('.typeStrip'))return;
 const select=b.form.elements.stageMode;
 function apply(n){if(![...select.options].some(o=>o.value===n))select.add(new Option(n,n));select.value=n;select.dispatchEvent(new Event('change',{bubbles:true}));b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('sel',x===b))}
 if(b.dataset.type!=='+')return apply(b.dataset.type==='General'?'':b.dataset.type);
 const p=pop(b,'New task type','<form class="form"><input name="kind" required maxlength="36" placeholder="Task type"><button class="primary">Add type</button></form>');
 p.querySelector('form').onsubmit=event=>{event.preventDefault();const n=event.target.kind.value.trim();if(n){apply(n);p.remove()}}
});
const canArt=s=>s&&(actor===boss||actor===s.supervisor);
function stepActions(t){return t.stageStep&&canArt(t)?(t.status!=='Complete'?btn('Finish stage','finishArt:'+t.id,'outline','star'):'')+btn('Revert stage','revertArt:'+t.id,'tab','revert'):''}
function artContext(t){return stageContext(t,$('.taskSurface'))}
function artTools(t){return stageTools(t)}
function artLog(t,ms,images=false){return stageLog(t,ms,images)}
function artPicture(m,f,i,pic){return variation(m,f,i,pic)}
async function studioExtra(a,v){
 const [id,part]=v.split('|'),t=tget(id);
 if(a==='shiftWeek'){shiftWeek=add(shiftWeek||monday(today()),+v);render()}
 else if(a==='shift')shiftEditor(v)
 else if(a==='staffNote'){
 const [d,n]=JSON.parse(decodeURIComponent(v));if(!ownsDept(d))return true;
 const p=pop(lastPress,'Comment','<form class="form"><textarea required placeholder="Supervisor comment"></textarea><button class="primary">Add</button></form>');p.querySelector('form').onsubmit=async e=>{e.preventDefault();const text=e.target.querySelector('textarea').value.trim();if(text&&await save(()=>(db.staffNotes||=[]).push({d,n,by:actor,text})))p.remove()}}
 else if(a==='connectNode'){const board=currentMood();if(!linkStart){linkStart=v;note('Choose Connect on a second card to toggle a link')}else{const from=linkStart;linkStart='';if(from!==v&&board.cards.some(x=>x.id===from))await save(()=>{const edges=board.edges||=[],i=edges.findIndex(pair=>pair.includes(from)&&pair.includes(v));if(i===-1)edges.push([from,v]);else edges.splice(i,1)})}}
 else if(a==='dateCard'){const p=pop(lastPress,'Date card','<form class="form"><input required placeholder="Milestone"><input type="date" required value="'+today()+'"><button class="primary">Add date</button></form>');p.querySelector('form').onsubmit=e=>{e.preventDefault();addMood({kind:'Calendar',name:e.target[0].value+' · '+e.target[1].value});p.remove()}}
 else if(a==='groupMode'){groupModes.set(decodeURIComponent(part),id);render()}
 else if(a==='strip'){const {set,items}=filterState('Calendar',id);if(part==='all')set.clear();else if(part==='clear')items.forEach(([k])=>set.add(k));else{const k=items[+part][0];set.has(k)?set.delete(k):set.add(k)}render()}
 else if(a==='peekMode'){localStorage.peekMode=localStorage.peekMode==='mini'?'full':'mini';render()}
 else if(a==='moveState'){current=id;await transition(part)}
 else if(a==='dockTask'){localStorage.cueDock=localStorage.cueDock==='yes'?'no':'yes';detail(current,detailTab)}
 else if(a==='finishArt'||a==='revertArt'){
 if(!t?.stageStep||!canArt(t))return true;const parent=tget(t.parent),done=a==='finishArt';
 if(parent.status==='Complete'){note('The parent task is finalized');return true}
 if(done&&db.tasks.some(s=>s.parent===id&&s.status!=='Complete')){note('Finish the tasks inside this stage first');return true}
 if(await save(()=>{t.status=done?'Complete':'Returned';if(done){t.submitted||=today();t.approvedBy=t.finalizedBy=actor}else{delete t.submitted;delete t.approvedBy;delete t.finalizedBy}
 const next=done?artSteps(parent).find(s=>s.status!=='Complete'):t;if(next)setStage(parent,next.stage,actor);
 db.messages.push({...msg(parent.id,t.title+(done?' finished':' returned for revision'),'Stage'),artStep:t.id})}))if(dialogBox.open)detail(parent.id,detailTab==='Gallery'?'Gallery':'Thread')
 }
 else return false;
 return true
}
document.addEventListener('change',e=>{if(e.target.id==='artTarget'){const d=document.querySelector('details[data-step="'+CSS.escape(e.target.value)+'"]');if(d){d.open=true;d.scrollIntoView({block:'nearest'})}}});
for(const evt of ['dragover','drop','dragleave'])document.addEventListener(evt,e=>{
 if(!Array.from(e.dataTransfer.types).includes('Files'))return;
 const host=e.target.closest('.taskSurface,#threadRail,dialog,.feedStream,#view'),form=host?.querySelector('.singleComposer');if(!form){const files=host?.querySelector('#galleryFiles');if(files){e.preventDefault();if(evt==='drop'){files.files=e.dataTransfer.files;files.dispatchEvent(new Event('change'))}}return}
 e.preventDefault();form.classList.toggle('fileOver',evt==='dragover');if(evt==='drop'){form.elements.photo.files=e.dataTransfer.files;form.elements.photo.dispatchEvent(new Event('change',{bubbles:true}))}
});
const groupModes=new Map(),foldedGroups=new Set();
function groupPanel(k,jobs){
 const key=filter+'|'+k,mode=groupModes.get(key)||'All',done=jobs.filter(t=>t.status==='Complete').length,color=filter==='Project'?col(jobs[0]):depColor(k);
 const visible=jobs.filter(t=>mode==='All'||(mode==='Immediate'?urgentWork(t):deliveryState(t)));
 return '<details class="panel jobGroup" style="--tag:'+color+'" data-foldgroup="'+E(key)+'" '+(foldedGroups.has(key)?'':'open')+'><summary>'+E(k)+' <small>'+done+'/'+jobs.length+' · '+Math.round(100*done/jobs.length)+'%</small></summary><div class="tabs">'+['All','Immediate','Completed'].map(x=>btn(x,'groupMode:'+x+'|'+encodeURIComponent(key),'tab '+(x===mode?'sel':''))).join('')+'</div>'+(treeRows(visible,'My tasks')||'<p class="tiny">No tasks in this view.</p>')+'</details>'
}
document.addEventListener('toggle',e=>{const k=e.target.dataset?.foldgroup;if(k&&e.target.isConnected)e.target.open?foldedGroups.delete(k):foldedGroups.add(k)},true);
function lanes(groups){
 const tasks=[...new Set([...groups.values()].flat())],states=['To plan','Assigned','Needs revision','In progress','In review','Approved','Finalized'];
 const state=t=>t.status==='Complete'?'Finalized':t.status==='Submitted'?'In review':t.status==='Returned'?'Needs revision':t.status==='Approved'?'Approved':planningNeeded(t)?'To plan':statusName(t)==='Assigned'?'Assigned':'In progress';
 return '<div class="lanes">'+states.map((k,i)=>{const jobs=tasks.filter(t=>state(t)===k);return jobs.length||i>=2?'<section data-lane="'+k+'" style="--tag:'+['#a78744','#5287a3','#c76445','#dd902e','#487fcf','#58a677','#257154'][i]+'"><h3>'+k+' <small>'+jobs.length+'</small></h3>'+jobs.map(cardBody).join('')+'</section>':''}).join('')+'</div>'
}
function sideGroup(label,ic,body){
 return '<div class="sideGroup"><div>'+btn(label==='Departments'?'Divisions':label,'directoryMode:'+label,'navitem '+(page==='Projects'&&indexMode===label&&!openDept&&!selectedProject?'sel':''),ic)+'<button aria-label="Toggle '+label+'" aria-expanded="'+(sessionStorage[label]==='open')+'" data-side="'+label+'">'+I('right')+'</button></div><div class="nestedNav" '+(sessionStorage[label]==='open'?'':'hidden')+'>'+body+'</div></div>'
}
document.addEventListener('click',e=>{
 const b=e.target.closest('.sideGroup button[data-side]');if(b){const list=b.parentNode.nextElementSibling;list.hidden=!list.hidden;sessionStorage[b.dataset.side]=list.hidden?'closed':'open';b.setAttribute('aria-expanded',!list.hidden)}
 const dot=e.target.closest('.chart circle,.comparisonChart circle');if(dot?.dataset.dashPoint)return dashPointOpen(dot);if(dot)pop(dot,'Score','<b>'+E(dot.querySelector('title')?.textContent||dot.ariaLabel)+'</b>');
});
function stripFilters(){
 if(scope!=='Studio'||!calExpanded)return '';
 return '<div class="stripFilters">'+['Dept','Projects'].map(kind=>{
 const {set,items}=filterState('Calendar',kind);
 return '<section><b>'+(kind==='Dept'?'Departments':kind)+'</b>'+btn('All','strip:'+kind+'|all','textbtn')+btn('Clear','strip:'+kind+'|clear','textbtn')+items.map(([key,n],i)=>'<button data-act="strip:'+kind+'|'+i+'" aria-pressed="'+(!set.has(key))+'" style="--tag:'+(kind==='Dept'?depColor(routeDepartment(key)):kind==='Projects'?col(tget(key)):'#4d7858')+'">'+E(n)+'</button>').join('')+'</section>'
 }).join('')+'</div>'
}
function photoTalk(item){
 const m=item.m,rootId=m.reply||m.id,host=$('#photoReactions');
 host.innerHTML='<div class="photoLikes">'+(stageOf(m)?'':reactionButtons(m))+'</div><h3>Chat</h3><div class="messageLog">'+chatHistory(db.messages.filter(x=>x.reply===rootId&&(!x.photoKey||x.photoKey===item.key)&&(!x.direct||x.direct.includes(actor))),false,false)+'</div><form class="photoTalk"><input required placeholder="Comment on this image"><button class="primary">Send</button></form>';
 if(item.f.type.startsWith('image/'))attachSketch35(host.querySelector('.photoLikes'),item)
 host.querySelector('form').onsubmit=async e=>{e.preventDefault();const input=e.target.querySelector('input');if(!input.value.trim()||input.disabled)return;input.disabled=true;try{await deliver({...msg(m.task,input.value.trim(),'Update'),reply:rootId,direct:m.direct,channel:m.channel,postChannels:m.postChannels,artStep:m.artStep,photoKey:item.key});if(host.isConnected){if($("#compareWall"))paintViewer();else photoTalk(item)}}catch(err){note(err.message);input.disabled=false}}
}
let shiftWeek='',linkStart='';
function staffAt(d){return [...new Set([leadFor(d),...teamMembers(d),...(db.subteams||[]).filter(g=>g.dept===d).flatMap(g=>g.members)])].filter(Boolean)}
function shiftLabel(s){if(!s)return '';const [h,m]=s.split(':');return (+h%12||12)+(m&&m!=='00'?':'+m:'')+(+h>=12?'p':'a')}
function workWeek(d,pairs){
 const start=shiftWeek||monday(today()),days=Array.from({length:7},(_,i)=>add(start,i)),names=pairs||staffAt(d).map(n=>[d,n]);
 return '<section class="workWeek"><div>'+btn('‹','shiftWeek:-7','tab')+'<b>'+fmt(start)+' – '+fmt(days[6])+'</b>'+btn('›','shiftWeek:7','tab')+'</div><div class="timeGrid"><b>Team</b>'+days.map(day=>'<small>'+fmt(day,{weekday:'short',day:'numeric'})+'</small>').join('')+names.map(([d,n])=>'<button data-act="staffInfo:'+E(n)+'">'+E(n.split(' ')[0])+(pairs&&workStyle==='Overlay'?'<small>'+E(d)+'</small>':'')+'</button>'+days.map(day=>{
 const v=db.shifts?.[JSON.stringify([d,n,day])];return '<button class="'+(v?.absent?'absent':v?'onTime':'')+'" data-act="shift:'+encodeURIComponent(JSON.stringify([d,n,day]))+'" '+(ownsDept(d)?'':'disabled')+'>'+(v?.absent?'Absent':v?E(shiftLabel(v.start))+'<br>'+E(shiftLabel(v.end)):'·')+'</button>'
 }).join('')).join('')+'</div>'+(ownsDept(d)?'<small>Choose a day to add hours or mark an absence.</small>':'')+'</section>'
}
function shiftEditor(v){
 const key=decodeURIComponent(v),[d,n,day]=JSON.parse(key);if(!ownsDept(d))return;
 const item=db.shifts?.[key],p=pop(lastPress,'Work hours','<form class="form"><b>'+E(n)+' · '+fmt(day)+'</b><label>Start<input type="time" name="start" value="'+E(item?.start||'09:00')+'"></label><label>End<input type="time" name="end" value="'+E(item?.end||'17:00')+'"></label><label><input type="checkbox" name="absent" '+(item?.absent?'checked':'')+'> Absent</label><button class="primary">Save hours</button><button name="clear">Clear day</button></form>');
 p.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.target,absent=f.absent.checked,start=f.start.value,end=f.end.value,remove=e.submitter.name==='clear';if(!remove&&!absent&&(!start||!end||end<=start))return note('Check the shift times');if(await save(()=>{db.shifts||={};if(remove)delete db.shifts[key];else db.shifts[key]={start,end,absent};(db.shiftChanges||=[]).push({n,d,day,by:actor,time:new Date().toISOString(),value:remove?'Cleared':absent?'Absent':start+' – '+end})}))p.remove()}
}
function teamDesk(){
 return departments().filter(ownsDept).map(d=>'<details class="panel pad" data-foldgroup="work'+E(d)+'" '+(foldedGroups.has('work'+d)?'':'open')+'><summary style="color:'+depColor(d)+'">'+E(d)+' · Delivery & notes</summary>'+staffAt(d).map(n=>{
 const jobs=db.tasks.filter(t=>t.parent&&taskDepts(t).includes(d)&&assigned(t).includes(n)),series=jobs.filter(scored),changes=(db.shiftChanges||[]).filter(c=>c.d===d&&c.n===n).slice(-5).reverse();
 return '<details class="workPerson"><summary>'+portrait(n)+E(n)+' · '+average(series)+'</summary>'+comparisonChart([{name:n,tasks:series,color:depColor(d)}])+changes.map(c=>'<p>'+fmt(c.day)+' · '+E(c.value)+' · '+E(c.by)+'</p>').join('')+btn('View profile','staffInfo:'+E(n),'tab')+btn('Add comment','staffNote:'+encodeURIComponent(JSON.stringify([d,n])),'tab')+(db.staffNotes||[]).filter(c=>c.d===d&&c.n===n).map(c=>'<p>'+E(c.by)+' · '+E(c.text)+'</p>').join('')+'</details>'
 }).join('')+'</details>').join('')
}
function moodEdges(){
 const box=$('#moodCanvas');if(!box)return;
 box.querySelector('svg.edges')?.remove();const edges=currentMood()?.edges||[];
 box.insertAdjacentHTML('afterbegin','<svg class="edges">'+edges.map(([a,b])=>{const pair=[a,b].map(k=>box.querySelector('[data-card="'+CSS.escape(k)+'"]'));if(pair.some(x=>!x))return '';return '<line '+pair.map((el,i)=>'x'+(i+1)+'="'+(el.offsetLeft+el.offsetWidth/2)+'" y'+(i+1)+'="'+(el.offsetTop+el.offsetHeight/2)+'"').join(' ')+' />'}).join('')+'</svg>')
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-addstage]');if(!b)return;
 const form=b.form,el=form.elements,mode=el.stageMode.value,name=el.stageName.value.trim();if(!name)return note('Enter a stage name');
 if(form.matches('.inlineProduction')){el.stageName.dataset.confirmed='yes';el.stageName.dispatchEvent(new Event('change',{bubbles:true}));return}
 if(await save(()=>rememberStage([mode,name,el.stageColor.value]))){el.stageKey.innerHTML=stageOptions(mode,mode+' / '+name,true);el.stageKey.dispatchEvent(new Event('change',{bubbles:true}));el.stageName.value='';note('Stage added')}
});
function laneAction(t,k){
 if(!t)return '';
 if(k==='In review'&&worksOn(t)&&work(t)&&t.due)return 'moveState:'+t.id+'|Submitted';
 if(t.stageStep&&canArt(t))return k==='Finalized'?'finishArt:'+t.id:k==='Needs revision'?'revertArt:'+t.id:'';
 if(k==='Approved'&&t.supervisor===actor&&t.status==='Submitted'&&!t.allowFinalize)return 'moveState:'+t.id+'|Approved';
 if(k==='Finalized'&&(actor===boss&&t.status==='Approved'||actor===t.supervisor&&t.allowFinalize&&['Approved','Submitted'].includes(t.status)))return 'moveState:'+t.id+'|Complete';
 if(t.supervisor===actor&&['Submitted','Approved'].includes(t.status))return k==='In progress'?'plainReturn:'+t.id:k==='Needs revision'?'moveState:'+t.id+'|Returned':'';
 return ''
}
let movingCard='';
document.addEventListener('dragstart',e=>{
 const tile=e.target.closest('[data-moving]');if(!tile)return;
 movingCard=tile.dataset.moving;e.dataTransfer.setData('text/plain',movingCard);
 document.querySelectorAll('[data-lane]').forEach(l=>l.classList.toggle('allowedLane',!!laneAction(tget(movingCard),l.dataset.lane)))
});
document.addEventListener('dragover',e=>{if(movingCard&&e.target.closest('[data-lane]'))e.preventDefault()});
document.addEventListener('drop',e=>{
 const lane=e.target.closest('[data-lane]');if(!movingCard||!lane)return;e.preventDefault();
 const act=laneAction(tget(movingCard),lane.dataset.lane);if(act)action(act);else note('This move is unavailable for your role or the current status.')
});
document.addEventListener('dragend',()=>{movingCard='';document.querySelectorAll('.allowedLane').forEach(l=>l.classList.remove('allowedLane'))});
