let moodId='',folderId='',sourceKind='My tasks';
const ownBoards=()=>(db.moodBoards||[]).filter(b=>b.by===actor);
const currentMood=()=>ownBoards().find(b=>b.id===moodId);
function moodSources(kind){
 if(kind==='Module items'&&window.qStudio)return window.qStudio.items.map(i=>({name:i.name,id:qUrl(qScope,qRoute,i.id),kind:qKinds[qRoute]}))
 if(kind==='Teams')return (db.subteams||[]).map(t=>({id:t.id,name:t.name,kind}));if(kind==='People')return db.people.map(n=>({kind,id:n,name:n,image:employeeData(n).photo?.url}));
 if(kind==='Departments')return departments().map(n=>({kind,id:n,name:n}));
 if(kind==='Artwork')return galleryFiles(db.messages.filter(m=>m.direct?m.direct.includes(actor):!m.task||tget(m.task)&&recallable(tget(m.task)))).filter(x=>x.f.type.startsWith('image/')).map(x=>({kind,id:x.key,name:x.f.filename||'Studio artwork',image:x.f.url})).concat(db.tasks.filter(t=>recallable(t)&&t.profilePhoto?.url).map(t=>({kind,id:'cover/'+t.id,name:t.title,image:t.profilePhoto.url})));
 const list=kind==='Projects'?visibleProjects():kind==='Workspace tasks'?db.tasks.filter(t=>t.parent&&recallable(t)):mine();return list.map(t=>({kind,id:t.id,name:t.title,image:t.profilePhoto?.url||coverPhoto(t)?.url}))
}
function moodWorkspace(){
 if(sessionStorage.legacyBoards==='1')return btn('‹ Project boards','qsCurrentBoards','tab')+personalWorkspace()
 const projects=visibleProjects().concat(db.tasks.filter(t=>t.tool42==='Mood board'&&t.owner===actor)).filter(t=>qOn('p/'+t.id,'writer'))
 return head('Mood boards',btn('New standalone board','qsFile42:Mood board','primary','plus')+btn('Saved personal boards','qsOldBoards','tab'))+'<div class="dsDirectory">'+projects.map(t=>{const s='p/'+t.id;return '<section>'+deskOpen(s,'writer',t.title,{board:'main'})+(db.deskCards?.[s]||[]).filter(c=>c.type==='Mood board').map(c=>deskOpen(s,'writer',c.name,{board:c.id})).join('')+(qLead(s)?btn('New board','qsBoardCard:'+s,'tab','plus'):'')+'</section>'}).join('')+'</div>'
}
function personalWorkspace(){
 const boards=ownBoards();if(!boards.some(b=>b.id===moodId)){moodId=boards[0]?.id||'';folderId=''}const b=currentMood(),f=b?.cards.find(c=>c.id===folderId);
 return head('Mood board',btn('New board','moodNew','primary','plus'))+'<details class="dsBoards"><summary>Project mood boards</summary>'+visibleProjects().map(t=>{const s='p/'+t.id;return '<div class="dsTools">'+deskOpen(s,'writer',t.title,{panel:'Team',board:'main'})+(db.deskCards?.[s]||[]).filter(c=>c.type==='Mood board').map(c=>deskOpen(s,'writer',c.name,{board:c.id,panel:'Team'})).join('')+(qLead(s)?btn('Add board','qsBoardCard:'+s,'tab'):'')+'</div>'}).join('')+'</details>'+(b?'<div class="moodToolbar"><select aria-label="Saved boards" data-mood-switch>'+boards.map(x=>option(x.id,x.name,b.id)).join('')+'</select>'+btn('Task','new','tab','plus')+btn('Date','dateCard','tab','calendar')+btn('Note','moodNote','tab','plus')+btn('Folder','moodFolder','tab','projects')+(f?btn('Back · '+E(f.name),'moodUp','tab','left'):'')+'</div><div class="moodLayout"><div class="moodScroller"><div class="moodCanvas" id="moodCanvas">'+b.cards.filter(c=>c.parent===folderId).map(saved=>{const c=liveMoodCard(saved);return '<article class="moodCard" data-card="'+E(c.id)+'" style="left:'+Number(c.x)+'px;top:'+Number(c.y)+'px"><div class="moodGrip" aria-label="Move card">⠿ '+E(c.kind)+'</div>'+(c.image?'<img src="'+E(c.image)+'" alt="">':'')+'<b>'+E(c.name)+'</b>'+qProgress(c)+'<div class="moodActions">'+btn('Connect','connectNode:'+c.id,'textbtn')+btn('Inside','moodEnter:'+c.id,'textbtn')+(c.source?btn('Open','moodOpen:'+c.id,'textbtn'):'')+btn('⋯','moodEdit:'+c.id,'textbtn')+'</div></article>'}).join('')+'</div></div><section class="moodSources"><h3>Workspace</h3><select aria-label="Card source" data-source-kind>'+opts([...(qRoute?['Module items']:[]),'My tasks','Workspace tasks','Projects','Departments','Teams','People','Artwork'],sourceKind)+'</select><input type="search" placeholder="Find a card" data-source-search>'+moodSources(sourceKind).map((s,i)=>'<button draggable="true" data-mood-source="'+i+'">'+(s.image?'<img src="'+E(s.image)+'" alt="">':'')+E(s.name)+'</button>').join('')+'</section></div>':'<p class="empty">Create a board to collect tasks, artwork and notes.</p>')
}
async function addMood(source,x,y){const b=currentMood();if(!b)return;const n=b.cards.filter(c=>c.parent===folderId).length;await save(()=>b.cards.push({id:uid(),kind:source.kind,name:source.name,source:source.id||'',image:source.image||'',parent:folderId,x:x??12+n%3*155,y:y??12+Math.floor(n/3)*130}))}
function bindMood(){moodEdges();
 const canvas=$('#moodCanvas');if(!canvas)return;const sources=moodSources(sourceKind);
 document.querySelector('[data-mood-switch]').onchange=e=>{moodId=e.target.value;folderId='';render()};
 document.querySelector('[data-source-kind]').onchange=e=>{sourceKind=e.target.value;render()};
 document.querySelector('[data-source-search]').oninput=e=>document.querySelectorAll('[data-mood-source]').forEach(n=>n.hidden=!n.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
 document.querySelectorAll('[data-mood-source]').forEach(n=>{n.ondragstart=e=>e.dataTransfer.setData('studio/card',n.dataset.moodSource);n.onclick=()=>addMood(sources[+n.dataset.moodSource])});
 canvas.ondragover=e=>e.preventDefault();canvas.ondrop=e=>{e.preventDefault();const value=e.dataTransfer.getData('studio/card'),r=canvas.getBoundingClientRect();const target=currentMood()?.cards.find(c=>c.id===e.target.closest('[data-card]')?.dataset.card)
 if(value!==''&&sources[+value]?.kind==='People'&&target&&tget(target.source)?.parent){
 const task=tget(target.source)
 if(!canPlan(task))return note('Only a task planner can assign people.')
 form(task)
 const el=Array.from($('#editor').querySelectorAll('[name=assigned]')).find(el=>el.value===sources[+value].id)
 if(el)el.checked=true
 return
 }
 if(value!==''&&sources[+value])addMood(sources[+value],Math.min(750,Math.max(0,e.clientX-r.left)),Math.max(0,e.clientY-r.top))};
 for(const h of canvas.querySelectorAll('.moodGrip'))h.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();const el=h.parentElement,c=currentMood().cards.find(x=>x.id===el.dataset.card),sx=e.clientX,sy=e.clientY;let x=c.x,y=c.y;h.setPointerCapture(e.pointerId);h.onpointermove=v=>{x=Math.min(canvas.clientWidth-el.offsetWidth,Math.max(0,c.x+v.clientX-sx));y=Math.max(0,c.y+v.clientY-sy);el.style.left=x+'px';el.style.top=y+'px';moodEdges()};h.onpointerup=async()=>{h.onpointermove=h.onpointerup=null;await save(()=>Object.assign(c,{x,y}))};h.onpointercancel=()=>{h.onpointermove=h.onpointerup=null;render()}}
}
async function moodAction(a,v){
 if(!a.startsWith('mood'))return false;const b=currentMood(),c=b?.cards.find(c=>c.id===v);
 if(a==='moodEnter'&&c){folderId=c.id;render()}
 if(a==='moodUp'){folderId=b?.cards.find(c=>c.id===folderId)?.parent||'';render()}
 if(a==='moodOpen'&&c){if(['Cutroom','SceneFlow'].includes(c.kind)&&c.source.startsWith('/?module='))window.open(c.source,'_blank','noopener');else if(c.kind==='Teams'){const t=db.subteams.find(t=>t.id===c.source);if(t)modal(t.name,E(t.description)+t.members.map(staffSummary).join(''))}else if(c.kind==='People')staffProfile(c.source);else if(c.kind==='Departments')await action('deptSpace:'+c.source);else if(c.kind==='Artwork'&&c.source.startsWith('cover/')){const asset=moodSources('Artwork').find(x=>x.id===c.source);if(asset)modal(asset.name,'<img style="max-width:100%" src="'+E(asset.image)+'" alt="Task cover">')}else if(c.kind==='Artwork')gallerySlide(c.source);else if(tget(c.source))detail(c.source);else note('This item is no longer available')}
 if(['moodNew','moodNote','moodFolder','moodEdit'].includes(a)){
  const edit=a==='moodEdit',label=a==='moodNew'?'Board name':a==='moodNote'?'Note':edit?'Edit card':'Folder name';if(edit&&!c)return true;
  const canNest=target=>{let t=target;while(t){if(t.id===v)return false;t=b.cards.find(x=>x.id===t.parent)}return true};
  modal(label,'<form class="form" id="moodForm"><textarea name="name" required maxlength="1000" aria-label="'+label+'">'+E(edit?c.name:'')+'</textarea>'+(edit?'<label>Location<select name="parent">'+option('','Board',c.parent)+b.cards.filter(canNest).map(t=>option(t.id,t.name,c.parent)).join('')+'</select></label>':'')+'<button class="primary">Save</button></form>');const f=$('#moodForm');f.onsubmit=async e=>{e.preventDefault();const name=f.elements.name.value.trim();if(!name)return;if(a==='moodNew'){const board={id:uid(),name,by:actor,cards:[]};if(await save(()=>(db.moodBoards||=[]).push(board))){moodId=board.id;folderId='';close()}}else if(edit){if(await save(()=>Object.assign(c,{name,alias:true,parent:f.parent.value})))close()}else{await addMood({kind:a==='moodNote'?'Note':'Folder',name});close()}}
 }return true
}

function liveMoodCard(c){if(!c.source)return c;const t=['My tasks','Workspace tasks','Projects'].includes(c.kind)&&tget(c.source);return t?{...c,name:c.alias?c.name:t.title,image:t.profilePhoto?.url||coverPhoto(t)?.url||c.image}:c}
