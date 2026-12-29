const assigned=t=>[...new Set([t?.owner,...(t?.assignees||[]),...(t?.assignedDept?db.teams?.[t.assignedDept]||[]:[]),...(t?.subteamId?(db.subteams||[]).find(s=>s.id===t.subteamId)?.members||[]:[])].filter(Boolean))];
const worksOn=t=>assigned(t).includes(actor);
const manages=t=>actor===boss||actor===t.supervisor||root(t).owner===actor;
function peoplePicker(t){
 return '<fieldset class="peoplePick"><legend>Assigned to</legend>'+[...db.people].sort((a,b)=>Number((db.teams?.[t?.team]||[]).includes(b))-Number((db.teams?.[t?.team]||[]).includes(a))).map(p=>'<label><input type="checkbox" name="assigned" value="'+E(p)+'" '+(assigned(t).includes(p)?'checked':'')+'><span>'+E(p)+'</span></label>').join('')+'</fieldset>'
}
const selectedPeople=f=>Array.from(f.querySelectorAll('input[name="assigned"]:checked'),i=>i.value);
let lockedAt=null;
function lockPage(){if(lockedAt!==null)return;lockedAt=window.scrollY;document.documentElement.classList.add('modalOpen')}
function unlockPage(){if(lockedAt===null)return;const y=lockedAt;lockedAt=null;document.documentElement.classList.remove('modalOpen');document.body.style.top='';window.scrollTo(0,y)}
function datesFor(t){
 const manager=manages(t),request=t.dateRequest;
 let pending=request?'<div class="pendingDate"><b>'+E(request.by)+' requested '+fmt(request.due)+'</b><p>'+E(request.reason||'')+'</p>'+(manager?btn('Approve date','approveDate:'+t.id,'primary')+btn('Decline','declineDate:'+t.id,'outline'):'')+'</div>':'';
 return pending;
}
let movingTask='';
function schedule(id){
 const t=tget(id);if(!t)return;
 if(!manages(t)&&!worksOn(t))return detail(id);
 const manager=canPlan(t);
 modal(manager?'Move dates':'Request due date','<form class="form" id="dateForm"><b>'+E(t.title)+'</b>'+(manager?'<div class="two"><label>Start date<input type="date" required name="start" value="'+(t.start||today())+'"></label><label>Due date<input type="date" required name="due" value="'+(t.due||today())+'"></label></div><div class="actions">'+btn('1 day earlier','shift:-1','light')+btn('1 day later','shift:1','light')+btn('Pick new start on calendar','pickStart:'+id,'outline','calendar')+'</div>':'<small>Supervisor · '+E(t.supervisor)+'</small><label>Requested due date<input type="date" required name="due" min="'+(t.start||'')+'" value="'+(t.dateRequest?.due||t.due||today())+'"></label><label>Reason<textarea name="reason" rows="2">'+E(t.dateRequest?.reason||'')+'</textarea></label>')+'<button class="primary">'+(manager?'Save dates':'Send request')+'</button></form>');
 const f=$('#dateForm');f.onsubmit=async e=>{e.preventDefault();if(manager&&f.due.value<f.start.value)return note('Due date must be on or after the start date.');
 if(!manager&&f.due.value===t.due)return note('Choose a different due date.');
 if(await save(()=>{if(manager){t.start=f.start.value;t.due=f.due.value;db.messages.push(msg(id,'Scheduled '+fmt(t.start)+' – '+fmt(t.due),'Schedule'))}else{t.dateRequest={by:actor,due:f.due.value,reason:f.reason.value.trim()};db.messages.push({...msg(id,'Requested due date: '+fmt(f.due.value)+(f.reason.value?' · '+f.reason.value:''),'Date request'),to:t.supervisor})}})){detail(id);note(manager?'Dates updated':'Request sent to '+t.supervisor)}}
}
async function decideDate(id,approve){const t=tget(id),r=t?.dateRequest;if(!r||!manages(t))return;if(approve&&t.start&&r.due<t.start)return note('The requested date precedes the current start date.');
 if(await save(()=>{if(approve){t.due=r.due;t.start||=r.due}delete t.dateRequest;db.messages.push({...msg(id,(approve?'Approved':'Declined')+' the requested due date '+fmt(r.due),'Schedule'),to:r.by})})){detail(id);note(approve?'Due date approved':'Request declined')}}
function pendingRequests(){const pending=db.tasks.filter(t=>t.dateRequest&&manages(t));return pending.length?'<section class="panel pad"><h3>Due date requests</h3>'+pending.map(t=>'<div class="planrow"><span><b>'+E(t.title)+'</b><small class="meta">'+E(t.dateRequest.by)+' · '+fmt(t.dateRequest.due)+'</small></span>'+btn('Review','open:'+t.id,'light')+'</div>').join('')+'</section>':''}
async function moveTo(d){let t=tget(movingTask);if(!t||!canPlan(t))return;const before={start:t.start,due:t.due};let span=t.start&&t.due?Math.max(0,diff(t.due,t.start)):0;
 if(await save(()=>{t.start=d;t.due=add(d,span);db.messages.push(msg(t.id,'Moved to '+fmt(d)+' – '+fmt(t.due),'Schedule'))})){movingTask='';chosen=d;week=monday(d);rememberCalendarMove(t.id,before,{start:t.start,due:t.due})}}
function taskEntry(value=''){
 const row=document.createElement('div');row.className='entryRow';row.innerHTML='<span class="entryBox" aria-hidden="true"></span><input aria-label="Task name" maxlength="160" autocomplete="off" enterkeyhint="next" placeholder="Add a task…"><button type="button" data-draft-edit>Assign / dates</button><button type="button" aria-label="Remove row">×</button>';
 const input=row.querySelector('input');input.value=value;
 row.querySelector('[data-draft-edit]').onclick=()=>editDraft(row);
 function indent(depth){row.dataset.depth=depth;row.style.paddingInlineStart=Math.min(depth*12,88)+'px'}row.indent=indent;
 function next(){if(!snapshotDraft(row))return;let n=taskEntry();n.indent(Number(row.dataset.depth)||0);row.after(n);n.querySelector('input').focus()}
 input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'){e.preventDefault();if(input.value.trim())next()}else if(e.key==='Tab'&&row.previousElementSibling){e.preventDefault();indent(e.shiftKey?Math.max(0,(+row.dataset.depth||0)-1):Math.min((+row.dataset.depth||0)+1,(+row.previousElementSibling.dataset.depth||0)+1))}else if(e.key==='Backspace'&&!input.value&&row.previousElementSibling){e.preventDefault();row.previousElementSibling.querySelector('input').focus();row.remove()}};
 input.onpaste=e=>{const lines=e.clipboardData.getData('text').split(/\r?\n/);if(lines.length<2)return;e.preventDefault();const tail=input.value.slice(input.selectionEnd);input.value=input.value.slice(0,input.selectionStart)+lines.shift();let last=row;for(const line of lines){const n=taskEntry(line);last.after(n);last=n}last.querySelector('input').value+=tail;last.querySelector('input').focus()};
 row.querySelector('[aria-label="Remove row"]').onclick=()=>{if(row.parentElement.children.length>1)row.remove();else{input.value='';input.focus()}};return row
}
function galleryTools(){return '<details><summary>Behind the scenes</summary><div id="btsTask59"></div></details>'+'<button class="galleryAdd" type="button" data-sketch59 title="Sketch" aria-label="Sketch">✎</button><label class="galleryAdd" aria-label="Add photos or videos" title="Add photos or videos">⊞<input type="file" id="galleryFiles" accept="image/*,video/*" multiple hidden></label><label class="galleryAdd" aria-label="Take a photo">'+I('camera')+'<input type="file" id="cameraFile" accept="image/*" capture="environment" hidden></label><label class="galleryAdd">Project file<input type="file" hidden multiple id="sourceFiles"></label><label class="galleryAdd">High-res<input type="file" hidden multiple id="hiFiles"></label>'}
function bindGallery(id){
 const picker=$('#galleryFiles'),t=tget(id);
 if($("#btsTask59"))bts59("task/"+id,t.title,root(t).id,$("#btsTask59"),!!(canPlan(t)||assigned(t).includes(actor)))
 picker.onchange=$('#cameraFile').onchange=$('#sourceFiles').onchange=$('#hiFiles').onchange=async e=>{
 const files=Array.from(e.target.files);if(!files.length)return;
 const kind=e.target.id==='sourceFiles'?'Project file':e.target.id==='hiFiles'?'High-res':'';
 const target={...artContext(t),postChannels:[...threadDestinations(t)]};
 const buttons=dialogBox.querySelectorAll('.galleryTools input');buttons.forEach(b=>b.disabled=true);
 try{const photos=[];for(const f of files)photos.push({...await uploadMedia(f),filename:f.name});await deliver({...msg(id,kind,'Progress',photos[0]),...target,photos,uploadKind:kind});note('Added to '+t.title)}catch(err){note(err.message)}finally{buttons.forEach(b=>b.disabled=false);if(current===id&&detailTab==='Gallery'&&picker.isConnected)detail(id,'Gallery')}
 }
}
