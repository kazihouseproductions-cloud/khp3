function timing(t){
 if(!t.parent){const open=db.tasks.filter(x=>x.parent&&desc(x,t.id)&&work(x));if(open.some(x=>x.due&&x.due<today()))return ['Delayed','#ce6969',0]}
 const date=t.submitted&&!work(t)?t.submitted:today();
 if(!t.due)return ['Unscheduled','#939b99',4];
 if(t.due<date)return ['Delayed','#ce6969',0];
 if(work(t)&&t.due===date)return ['Due today','#d89943',1];
 return ['On time','#67a789',2]
}
function recallable(t){return !!t&&(manages(t)||worksOn(t)||t.creator===actor)}
function pop(anchor,label,html){
 document.querySelectorAll('.deskPop').forEach(p=>p.remove());
 const p=document.createElement('div');p.className='deskPop';p.setAttribute('popover','manual');p.setAttribute('aria-label',label);p.innerHTML=html;
 const host=anchor?.closest('dialog')||document.body;host.append(p);p.showPopover();

 function place(){const r=anchor?.getBoundingClientRect()||{left:16,top:80,bottom:100};const vv=window.visualViewport,top=vv?.offsetTop||0,bottom=top+(vv?.height||innerHeight),h=p.offsetHeight;
 p.style.left=Math.max(8,Math.min(innerWidth-p.offsetWidth-8,r.left))+'px';
 p.style.top=Math.max(top+8,Math.min(bottom-h-8,r.bottom+5+h<=bottom?r.bottom+5:r.top-h-5))+'px'}
 place();const ro=new ResizeObserver(place);ro.observe(p);window.visualViewport?.addEventListener('resize',place);
 p.addEventListener('toggle',e=>{if(e.newState==='closed'){ro.disconnect();window.visualViewport?.removeEventListener('resize',place);p.remove()}});return p;
}
function accessibleRoots(){return db.tasks.filter(t=>!t.parent&&(recallable(t)||db.tasks.some(c=>c.parent&&recallable(c)&&root(c).id===t.id)))}
function personalList(){
 let project;
 project=db.tasks.find(t=>!t.parent&&!t.standalone&&t.inboxFor===actor);if(!project){project={id:uid(),parent:'',title:actor.split(' ')[0]+'’s task list',inboxFor:actor,creator:actor,owner:actor,assignees:[actor],team:'',supervisor:actor,status:'In progress',priority:2};db.tasks.push(project)}
 return project
}
function newQuickTask(name,{parent='',department='',due='',owner='',supervisorName=''}={}){
 const project=tget(parent)||personalList();
 const task={id:uid(),parent:project.id,title:name,caption:'',creator:actor,owner,assignees:owner?[owner]:[],team:department||project.team||'',start:due,due,status:'In progress',priority:2,final:true,supervisor:supervisorName||leadFor(department||project.team)};
 db.tasks.push(task);return task
}
function quickAdd(anchor,d){
 const roots=accessibleRoots().filter(t=>!t.inboxFor),items=calendarTasks().filter(t=>t.due===d);
 const p=pop(anchor,'Add to calendar','<div class="popTitle"><b>'+fmt(d,{weekday:'short',month:'short',day:'numeric'})+'</b><button aria-label="Close">×</button></div>'+'<form class="quickDate"><input required name="name" maxlength="160" placeholder="Task name" aria-label="Name"><select name="kind" aria-label="Item type">'+opts(['Task','Milestone','Holiday'])+'</select>'+((db.calendars||[]).length?calendarChoice(onlyCalendar35()):'')+'<div class="dateRange"><label>Start<input type="date" name="begin" required value="'+d+'"></label><label>End<input type="date" name="end" required value="'+d+'"></label></div><details><summary>More details</summary><label>Project<select name="parent">'+option('','General')+roots.map(t=>option(t.id,t.title)).join('')+'</select></label><label>Assigned to<select name="owner">'+option('','Unassigned')+(staffRole(actor)==='Worker'?[actor]:db.people).map(s=>option(s,s,scope==='Mine'?actor:'')).join('')+'</select></label><label>Description<textarea name="caption" rows="2"></textarea></label></details><button class="primary">Add</button></form>'+markerLabels(d)+(items.length?'<div class="duePeek">'+items.map(t=>btn(E(t.title),'open:'+t.id,'taskRef')).join('')+'</div>':''));
 p.querySelector('.popTitle button').onclick=()=>p.hidePopover();const f=p.querySelector('form');f.elements.namedItem('name').focus({preventScroll:true});
 miniCalendar(p,[f.begin,f.end],'begin');
 f.kind.onchange=()=>{f.elements.namedItem('name').placeholder=f.kind.value+' name';f.querySelector('details').hidden=f.kind.value!=='Task';f.querySelector('.dateRange').hidden=f.kind.value==='Milestone';f.begin.disabled=f.end.disabled=f.kind.value==='Milestone';f.elements.namedItem('name').focus()};
 f.onsubmit=async e=>{e.preventDefault();const name=f.elements.namedItem('name').value.trim();if(!name)return;if(f.kind.value!=='Milestone'&&f.end.value<f.begin.value)return note('End must be on or after start.');if(await save(()=>{if(f.kind.value==='Task'){const task=newQuickTask(name,{parent:f.parent.value,due:f.end.value,owner:f.owner.value});task.calendarId=f.elements.calendarId?.value||'';task.start=f.begin.value;task.caption=f.caption.value.trim()}else(db.markers||=[]).push({id:uid(),title:name,calendarId:f.elements.calendarId?.value||'',kind:f.kind.value,date:f.kind.value==='Milestone'?d:f.begin.value,end:f.kind.value==='Milestone'?d:f.end.value,by:actor})})){p.remove();note('Added to '+fmt(d))}};
 p.querySelectorAll('[data-act]').forEach(b=>b.addEventListener('click',()=>p.hidePopover()))
}
function paintRef(f){const box=f.querySelector('.pickedTask'),t=tget(f.dataset.ref);if(!box)return;box.hidden=!recallable(t);if(!box.hidden){box.innerHTML=I('tasks')+'<span>'+E(t.title)+'</span><button type="button" aria-label="Remove reference">×</button>';box.querySelector('button').onclick=()=>{f.dataset.ref='';paintRef(f);f.elements.body.dispatchEvent(new Event('input'))}}}
function bindRecall(form,context,changed){
 paintRef(form);form.querySelector('.recall').onclick=()=>{
 const c=context(),parent=c.reply&&db.messages.find(m=>m.id===c.reply),channel=c.channel||tget(c.task)?.team||feedTeam;
 const peer=c.direct?.find(x=>x!==actor)||(parent?.by!==actor&&parent?.by)||db.messages.filter(m=>!m.direct&&channelOf(m)===channel&&m.by!==actor).at(-1)?.by;
 const tasks=db.tasks.filter(t=>t.parent&&recallable(t));const score=t=>(peer&&assigned(t).includes(peer)?100:0)+(taskDepts(t).includes(channel)?40:0)+(t.status==='Complete'?-150:work(t)?20:0)+(t.id===c.task?70:0);
 tasks.sort((a,b)=>score(b)-score(a)||(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title));
 const trigger=form.querySelector('.recall'),existing=form.querySelector('.recallDock');
 if(existing){existing.remove();trigger.setAttribute('aria-expanded','false');form.elements.body.focus();return}
 const p=document.createElement('section');p.className='recallDock';p.setAttribute('aria-label','Task reference');
 p.innerHTML='<div class="recallHead"><input class="recallSearch" maxlength="160" aria-label="Search or name a task" placeholder="Find or name a task"><button type="button" aria-label="Close task picker">×</button></div><div class="recallList"></div><button type="button" class="recallCreate">＋ Create task</button>';
 form.prepend(p);trigger.setAttribute('aria-expanded','true');
 const search=p.querySelector('input'),list=p.querySelector('.recallList');
 function dismiss(){p.remove();trigger.setAttribute('aria-expanded','false');form.elements.body.focus({preventScroll:true})}
 p.querySelector('.recallHead button').onclick=dismiss;
 p.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss()}};
 function pick(t){form.dataset.ref=t.id;paintRef(form);changed();dismiss()}
 function results(){const q=search.value.trim().toLowerCase();list.replaceChildren();for(const t of tasks.filter(t=>(t.title+' '+proj(t)).toLowerCase().includes(q))){let b=document.createElement('button');b.type='button';b.innerHTML='<b>'+E(t.title)+'</b><small>'+E(proj(t))+'</small>';b.onclick=()=>pick(t);list.append(b)}if(!list.childElementCount)list.textContent='No matching tasks.';p.querySelector('.recallCreate').textContent=q?'＋ Create “'+search.value.trim()+'”':'＋ Create task'}
 async function create(){const name=search.value.trim();if(!name){search.focus();return}let t;if(await save(()=>{t=newQuickTask(name,{parent:recallable(tget(c.task))?c.task:'',department:c.direct?'':channel==='Studio'?'':channel})},refreshLive)){pick(t);note('Task created')}}
 p.querySelector('.recallCreate').onclick=create;search.oninput=results;search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();create()}};results();search.focus({preventScroll:true})
 }
}
function messageMedia(m){
 const files=m.photos?.length?m.photos:[m.media].filter(Boolean);if(!files.length)return qAttachment(m)+deskChips(m);
 const body=files.map((f,i)=>{if(isSharedDoc(f))return docLink(m,f,i);if(f.type?.startsWith('image/')&&/^\/media\/[a-f\d-]{36}$/i.test(f.url))return artPicture(m,f,i,'<button type="button" data-act="gallerySlide:'+E(m.id)+'|'+i+'" aria-label="Open photo '+(i+1)+'"><img loading="lazy" src="'+E(f.url)+'" alt="'+E(f.filename||'Photo by '+m.by)+'"></button>');return media({...m,media:f})}).join('');
 return '<div class="inlinePhotos">'+body+'</div>'+qAttachment(m)+deskChips(m)
}
function reactControl(m){
 const counts=Object.entries(m.reactions||{}).filter(([,users])=>users.length).map(([emoji,users])=>E(emoji)+' '+users.length).join('  ');
 const add='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M13 3a9 9 0 1 0 8 10M19 2v7m-3.5-3.5h7M7.5 14c2 3 5 3 7 0"/><circle cx="8" cy="10" r=".65"/><circle cx="13" cy="10" r=".65"/></svg>';
 return '<button type="button" class="textbtn messageReact '+(counts?'hasReactions':'addReaction')+'" aria-label="React to message">'+(counts||add)+'</button>'
}
function threadNavigation(){
 const head=dialogBox.querySelector('.modalhead');head.querySelectorAll('button').forEach(b=>b.remove());head.insertAdjacentHTML('afterbegin',btn('Back','threadBack','tab','left'));
 const inner=dialogBox.firstElementChild;inner.classList.add('threadSheet');inner.animate([{transform:'translateX(65%)',opacity:.35},{transform:'translateX(0)',opacity:1}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:170,easing:'ease-out'})
}
async function leaveThread(){const inner=dialogBox.firstElementChild;if(!inner?.classList.contains('threadSheet'))return;await inner.animate([{transform:'translateX(0)'},{transform:'translateX(65%)',opacity:0}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:150,easing:'ease-in'}).finished;if(inner===dialogBox.firstElementChild)popupBack()}
function messageMenu(el,name,anchor=el){const m=db.messages.find(x=>x.id===el.dataset.message);if(!m)return;
 const p=pop(anchor,'Message actions','<button class="textbtn makeFrom">Create task from text</button><button class="pinMsg">'+(m.pinned?'Unpin message':'Pin to resources')+'</button>');p.querySelector('.pinMsg').onclick=async()=>{if(await save(()=>{m.pinned=!m.pinned},refreshLive))p.remove()};
 p.querySelector('.makeFrom').onclick=async()=>{
   const title=Array.from(name.trim()).slice(0,160).join('');if(!title)return;
   if(typeof portalPostId==='function'&&!qParams.has('localModule')&&window.parent!==window){
     const post=!m.direct&&portalPostId(m);
     if(!post)return note('Open a shared project message to create a Portal task.');
     p.remove();
     tellPortal({type:'khp:messageTask',project:portalProjectId,post,text:title,request:crypto.randomUUID()});
     return;
   }
   let t;if(await save(()=>{t=newQuickTask(title,{parent:recallable(tget(m.task))?m.task:'',department:m.direct?'':channelOf(m)});(m.linked||=[]).push(t.id)},refreshLive)){p.remove();note('Task created')}
 }
}
let holdTimer,ignoreTap=0;
document.addEventListener('pointerdown',e=>{clearTimeout(holdTimer);const el=e.target.closest('.chatLine');if(!el||e.target.closest('button,a,audio'))return;const x=e.clientX,y=e.clientY;
 const clear=()=>{clearTimeout(holdTimer);window.removeEventListener('pointermove',moved);window.removeEventListener('pointerup',clear);window.removeEventListener('pointercancel',clear)};
 const moved=ev=>{if(Math.hypot(ev.clientX-x,ev.clientY-y)>9)clear()};window.addEventListener('pointermove',moved);window.addEventListener('pointerup',clear);window.addEventListener('pointercancel',clear);
 holdTimer=setTimeout(()=>{clear();const value=getSelection()?.toString()||el.querySelector('p')?.textContent||'Photo review';ignoreTap=Date.now()+700;messageMenu(el,value)},550)});
document.addEventListener('click',e=>{const line=e.target.closest('.chatLine');if(!line)return;const m=db.messages.find(x=>x.id===line.dataset.message);if(!m)return;
 if(e.target.closest('.messageMore')){messageMenu(line,m.text||'Shared media',e.target.closest('button'));return}
 if(e.target.closest('.messageReact')){const p=pop(e.target.closest('.messageReact'),'Reactions','<div class="emojiChoices">'+['👍','❤️','🎉','👀','✅'].map(icon=>'<button>'+icon+'</button>').join('')+'</div>');p.onclick=async ev=>{const icon=ev.target.closest('button')?.textContent;if(!icon)return;if(await save(()=>{const r=m.reactions||={},users=r[icon]||[];r[icon]=users.includes(actor)?users.filter(x=>x!==actor):[...users,actor]},refreshLive))p.remove()};return}
 if(e.target.closest('button,a,audio')||Date.now()<ignoreTap)return;const sel=getSelection()?.toString().trim();if(sel){messageMenu(line,sel);return}if(line.closest('#replyLog'))return;if(line.closest('.artStage')){const sel=$('#artTarget');if(sel)sel.value=line.closest('[data-step]').dataset.step;$('#post textarea')?.focus();return}
 const b=line.querySelector('[data-act^="reply:"]');if(b)b.click();else{if(dialogBox.open)priorPopup={node:dialogBox.firstElementChild,current,detailTab,activeThread,directPeer,y:dialogBox.scrollTop};openReplies(m.reply||m.id)}
});
document.addEventListener('keyup',e=>{if(e.key==='Enter'&&e.target.matches('.chatLine'))e.target.click()});
document.addEventListener('pointerup',()=>{const sel=getSelection();if(!sel?.toString().trim())return;const el=sel.anchorNode?.parentElement?.closest('.chatLine');if(el){ignoreTap=Date.now()+500;messageMenu(el,sel.toString())}});
document.addEventListener('pointerdown',e=>{for(const el of document.querySelectorAll('details.depFilter[open]'))if(!el.contains(e.target))el.open=false});
