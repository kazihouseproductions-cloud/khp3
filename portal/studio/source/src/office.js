const undoStack=[];
let ledgerKey='',ledgerScope='',ledgerData=null,studioExpanded=true,calExpanded=true;
function rememberChange(item){
 undoStack.push({...item,actor,label:undoDescription(item)});showUndo();if(undoStack.length>24)undoStack.shift()
}
async function undoOffice(){
 const u=undoStack.at(-1);if(!u||u.actor!==actor)return note('No more changes to undo in this session');
 if(busy)return;
 if(u.revert){undoStack.pop();u.revert();render();note('Undid '+u.label);return}
 if(u.token){
  try{const restored=await finance({op:'undo',token:u.token,revision:u.revision,key:u.key});undoStack.pop();const earlier=undoStack.findLast(a=>a.token);if(earlier)earlier.revision=restored.revision;if(u.invites)await save(()=>db.budgetInvites=u.invites,()=>{},false,true);if(u.key||page==='Budget'&&ledgerKey)await budget(u.scope||ledgerScope);else close();note('Undid '+u.label);showUndo()}catch(e){if(undoStack.at(-1)===u&&e.message.includes('Budget changed'))undoStack.pop();note(e.message)}return
 }
 if(rev!==u.revision)return note('Workspace changed elsewhere. Undo stopped to protect newer work.');
 const ok=await save(()=>{db=structuredClone(u.data)},()=>{},true,true);
 if(ok){undoStack.pop();const prev=undoStack.findLast(x=>x.data);if(prev&&prev.revision===u.before)prev.revision=rev;lastMove=null;if(selectedProject&&!tget(selectedProject))selectedProject='';close();note('Undid '+u.label);showUndo()}
}
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&!e.target.closest('input,textarea,[contenteditable]')){e.preventDefault();undoOffice()}});
const money=n=>'৳'+n.toLocaleString('en-IN',{maximumFractionDigits:2});
const scopesList=()=>[[qScope,deskProject()?.title||"Project"]];
const scopeName=s=>(s?.startsWith('p/')&&tget(s.slice(2))?.title)||scopesList().find(a=>a[0]===s)?.[1]||s;
const scopePeople=s=>[...new Set([...basePeople(s),...(db.subteams||[]).filter(t=>t.dept===s.slice(2)).flatMap(t=>t.members)])];
const basePeople=s=>s.startsWith('d/')?staffAt(s.slice(2)):s.startsWith('p/')?[...new Set(db.tasks.filter(t=>root(t).id===s.slice(2)).flatMap(t=>[...assigned(t),t.owner,t.supervisor]).filter(Boolean))]:db.people;
const hasBudget=s=>s===qScope&&db.portal.manager
const costOptions=(cls='navitem')=>btn('Add expense','expense',cls,'plus')+btn('Request budget','requestBudget',cls,'chart')+(db.portal.manager?btn('Budget','budget',cls,'chart'):scopesList().some(([s])=>hasBudget(s))?btn('My budgets','budget',cls,'chart'):'');
const costNav=(cls='navitem')=>btn('Expense','qsCosts',cls,'chart')
async function finance(payload){
 const r=await portalRequest('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile42:actor,scope42:ledgerScope,key:ledgerKey,...payload})});
 const v=await r.json();if(!r.ok)throw Error(v.error);return v
}
function officeForm(title,html,submit,label='Save'){
 modal(title,'<form class="form" id="officeForm">'+html+'<button class="primary">'+label+'</button><small role="alert"></small></form>');
 const f=$('#officeForm');f.onsubmit=async e=>{e.preventDefault();if(f.dataset.saving)return;f.dataset.saving='1';try{await submit(Object.fromEntries(new FormData(f)),f)}catch(err){f.querySelector('[role=alert]').textContent=err.message}finally{delete f.dataset.saving}};return f
}
const costDate=()=>'<label>Date<input type="date" name="date" value="'+today()+'" required></label>';
const qtyInput='<label>Quantity<input name="qty" type="number" min=".01" step=".01" value="1" required></label>';
const scopeOptions=s=>scopesList().map(([id,n])=>option(id,n,s)).join('');
async function receiptPhoto(file){
 if(!file?.size)return '';
 const img=await createImageBitmap(file),c=document.createElement('canvas'),scale=Math.min(1,1500/Math.max(img.width,img.height));
 c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();return c.toDataURL('image/jpeg',.74)
}
function addExpense(scope,request=false){
 const f=officeForm(request?'Request budget':'Add expense','<label>Charge to<select name="scope">'+scopeOptions(scope)+'</select></label>'+costDate()+'<label>Type<select name="kind"><option>Item</option><option>Service</option></select></label><label>Description<input name="item" required></label><div class="two">'+qtyInput+'<label>Unit price (৳)<input type="number" name="price" required min="0" step=".01"></label></div><output>৳0</output><label>Receipt photo<input name="photo" type="file" accept="image/*"></label>',async x=>{
 const token=uid(),receipt=await receiptPhoto(x.photo),r=await finance({...x,key:'',op:'submit',request,token,receipt,by:actor,qty:+x.qty,price:+x.price});rememberChange({token,revision:r.revision,key:'',label:request?'budget request':'expense submission'});close();if(page==='Budget'&&ledgerKey)await budget(ledgerScope);note('Sent for budget review')
 },'Submit for review');f.oninput=()=>f.querySelector('output').value=money(+f.qty.value*f.price.value)
}
async function ledgerSave(data){
 const token=uid(),r=await finance({...data,by:actor,token,revision:ledgerData.revision});
 rememberChange({token,revision:r.revision,key:ledgerKey,scope:ledgerScope,invites:['grant','revoke'].includes(data.op)?structuredClone(db.budgetInvites||[]):null});await budget(ledgerScope)
}
function amountOf(r,rates){
 if(r.price!=null)return r.qty*r.price;
 const rate=rates.find(a=>a.name===r.item);return rate?r.qty*rate.salary/rate.days/(r.kind==='Hours'?rate.hours:1):null
}
async function budget(scope='',person=''){
 if(!db.portal.manager||person)return
 scope=qScope
 if(actor!==boss&&!scope)scope=scopesList().find(([s])=>hasBudget(s))?.[0]||''
 ledgerScope=scope
 const who=actor,auth=ledgerKey;
 const v=await finance({op:'read'});if(actor!==who||auth!==ledgerKey)return;
 if(!v.setup&&actor===boss){
 const secret=uid();return officeForm('Set up accounting','<p>Save this private admin key in a password manager. You will need it each time you reopen accounting. It cannot be recovered here.</p><input readonly value="'+secret+'"><label><input type="checkbox" required> I saved the key</label>',async()=>{await finance({op:'setup',key:secret});ledgerKey=secret;await budget(scope,person)},'Enable accounting')
 }
 if(!v.admin&&!v.scope)return officeForm('Unlock budget','<label>Budget access key<input type="password" required name="secret" autocomplete="off"></label><small>Ask the studio lead for your project or department key.</small>',async x=>{ledgerKey=x.secret.trim();try{const read=await finance({op:'read'});if(read.scope&&scope&&scope!==read.scope)throw Error('Choose the key for this budget.');await budget(scope,person)}catch(e){ledgerKey='';throw e}},'Unlock');
 if(v.scope&&scope&&scope!==v.scope){lockAccounting();return budget(scope)}if(v.admin&&actor!==boss){ledgerKey='';throw Error('Switch to the studio lead profile first.')}
 ledgerData=v;ledgerScope=scope=v.scope||scope;
 if(person&&v.admin)return setRate(person);
 const rows=v.rows.filter(r=>!scope||r.scope===scope).sort((a,b)=>b.date.localeCompare(a.date)),approved=rows.filter(r=>r.request&&!r.pending&&!r.declined),posted=rows.filter(r=>!r.pending&&!r.request&&!r.declined),pending=rows.filter(r=>r.pending);
 const sum=rs=>rs.reduce((n,r)=>n+(amountOf(r,v.rates)||0),0),labor=posted.filter(r=>r.price==null),total=k=>+labor.filter(r=>r.kind===k).reduce((n,r)=>n+r.qty,0).toFixed(2);
 const breakdown=!scope&&posted.length?'<details><summary>Totals by budget</summary>'+[...new Set(posted.map(r=>r.scope))].map(k=>{const list=posted.filter(r=>r.scope===k);return btn(E(scopeName(k))+' · '+money(sum(list)),'budget:'+k,'pickRow')}).join('')+'</details>':'';
 const table=list=>'<div class="ledgerScroll"><table><thead><tr><th>Date / budget</th><th>Item / person</th><th>Qty</th><th>Unit</th><th>Total</th><th></th></tr></thead><tbody>'+list.map(r=>{
 const value=amountOf(r,v.rates);
 return '<tr><td>'+E(r.date)+'<small>'+E(scopeName(r.scope))+'</small></td><td>'+E(r.item)+'<small>'+E((r.request?'Request · ':'')+r.kind+' · '+r.by)+'</small>'+(r.receipt?btn('Receipt','receipt:'+r.id,'textbtn'):'')+'</td><td>'+r.qty+'</td><td>'+(value===null?'':money(value/r.qty))+'</td><td>'+(value===null?'–':money(value))+'</td><td>'+(r.pending?btn('Review','reviewCost:'+r.id,'tab'):'')+btn(r.pending?'Decline':'Remove',(r.pending?'declineRequest:':'removeCost:')+r.id,'textbtn')+'</td></tr>'
 }).join('')+'</tbody></table></div>';
 renderBudget('<div class="ledger"><div class="officeBar">'+(v.admin?'<select id="budgetScope">'+option('','All studio budgets',scope)+scopeOptions(scope)+'</select>':'<b>'+E(scopeName(scope))+'</b>')+(v.local42?'':btn('Lock','lockLedger','tab'))+btn('Undo','officeUndo','tab')+'</div><section class="balance"><small>'+(v.admin?'Total including priced labor':'Approved expenses')+'</small><h2>'+money(sum(posted))+'</h2>'+total('Hours')+' hours · '+total('Days')+' days'+(v.admin?' · Labor '+money(sum(labor))+(labor.some(r=>amountOf(r,v.rates)===null)?'<p>Some labor is excluded until salary rates are set.</p>':''):'')+'</section><div class="officeBar">'+btn('Expense','expense:'+scope,'tab','plus')+btn('Labor','labor','tab','plus')+(v.admin?btn('Salaries','rates','tab')+(v.local42?'':btn('Access','grantBudget','tab')):'')+'</div>' +breakdown+(pending.length?'<h3>Awaiting review</h3>'+table(pending):'')+(approved.length?'<h3>Approved requests · '+money(sum(approved))+'</h3><small>Reserved funds are excluded from posted expenses.</small>'+table(approved):'')+'<h3>Posted entries</h3>'+(posted.length?table(posted):'<p>No entries yet.</p>')+(rows.some(r=>r.declined)?'<details><summary>Declined</summary>'+table(rows.filter(r=>r.declined))+'</details>':'')+'</div>',scope);
 if($('#budgetScope'))$('#budgetScope').onchange=e=>budget(e.target.value)
}
function setRate(name){
 const r=ledgerData.rates.find(a=>a.name===name);
 officeForm(name,'<p>Current rates apply to all logged time, including past entries.</p>'+[['salary','Monthly salary (৳)',0],['days','Paid days per month',22],['hours','Hours per day',8]].map(([k,label,n])=>'<label>'+label+'<input name="'+k+'" type="number" required min="'+(k==='salary'?0:.01)+'" step=".01" value="'+(r?.[k]??n)+'"></label>').join(''),x=>ledgerSave({op:'rate',name,salary:+x.salary,hours:+x.hours,days:+x.days}))
}
function laborForm(){
 const f=officeForm('Log labor',(ledgerScope?'<b>'+E(scopeName(ledgerScope))+'</b>':'<label>Budget<select name="scope">'+scopeOptions('general')+'</select></label>')+costDate()+'<label>Member<select name="item" required></select></label><div class="two">'+qtyInput+'<label>Unit<select name="kind"><option>Hours</option><option>Days</option></select></label></div>',x=>ledgerSave({...x,op:'labor',scope:ledgerScope||x.scope,qty:+x.qty}));
 const refresh=()=>f.elements.namedItem('item').innerHTML=opts(db.people);if(f.scope)f.scope.onchange=refresh;refresh()
}
function grantForm(){
 officeForm('Budget access','<label>Person<select name="name">'+opts(db.people)+'</select></label><label>Budget<select name="scope">'+scopeOptions(ledgerScope)+'</select></label><p>Each key allows review and editing for one budget. Salaries stay private.</p>'+ledgerData.grants.map(g=>'<div>'+E(g.name+' · '+scopeName(g.scope))+btn('Revoke','revokeBudget:'+g.id,'textbtn')+'</div>').join(''),async x=>{
 const secret=uid();await ledgerSave({...x,op:'grant',secret});
 await save(()=>{(db.budgetInvites||=[]).push({...x,id:ledgerData.grants.at(-1).id})},()=>{},false,true);
 modal('Access for '+x.name,'<p>Share this key privately for '+E(scopeName(x.scope))+'. It is shown once.</p><input style="width:100%" readonly value="'+secret+'">')
 },'Create access key')
}
function staffSummary(n){
 const info=employeeData(n),series=db.tasks.filter(t=>t.parent&&scored(t)&&(t.finalAssignees||assigned(t)).includes(n)),ok=dashboardAccess(n);
 return '<button class="officePerson" data-act="staffInfo:'+E(n)+'">'+portrait(n)+'<span><b>'+E(n)+'</b><small>'+E(info.position||staffRole(n))+'</small></span>'+(ok?'<span>Delivery '+average(series)+'<small>View dashboard</small></span>':'')+'</button>'
}
function boardOffice(s){
 const teams=(db.subteams||[]).filter(t=>t.dept===s.slice(2)),names=scopePeople(s);
 return '<div class="officeBar">'+btn('Expense','qsExpense:'+s,'tab','plus')+'</div><details class="officeTeam"><summary>Team '+names.map(initialsBadge).join('')+'</summary>'+names.map(staffSummary).join('')+teams.map(t=>'<details class="subgroup"><summary>'+E(teamLabel(t))+' '+t.members.map(initialsBadge).join('')+'</summary><p>'+E(t.description)+'</p>'+t.members.map(n=>staffSummary(n)+'<small>'+E(t.positions?.[n])+'</small>').join('')+'</details>').join('')+((s.startsWith('d/')?ownsDept(s.slice(2)):canPlan(tget(s.slice(2))))?btn('Manage teams','officeTeams:'+s.slice(2),'tab'):'')+'</details>'
}
function recentTalks(){
 const seen=new Set();let html='';
 for(const m of [...db.messages].reverse()){
 if(!humanMessage(m)||m.channel==='Item only'||m.direct&&!m.direct.includes(actor))continue;
 if(m.direct||!taskIdsFor(m).length){
 const who=m.direct?m.direct.find(n=>n!==actor):channelOf(m),key=(m.direct?'dm:':'#')+who
 if(!who||seen.has(key))continue;seen.add(key);html+=btn(E((m.direct?'@':'#')+who),m.direct?'qsDM:'+who:'channel:'+who,'navitem')
 if(seen.size>=10)break
 continue
 }
 for(const id of taskIdsFor(m)){const t=tget(id);if(!t||seen.has(id)||!recallable(t))continue;seen.add(id);html+=btn(E(t.title),'recentTalk:'+id,'navitem '+(talkTask===id?'sel':''));}if(seen.size>=10)break
 }
 return '<details class="recentTalks" open><summary>Recent</summary>'+ (html||'<small>No conversations yet</small>')+'</details>'
}
function lockAccounting(){ledgerKey='';ledgerScope='';ledgerData=null;for(let i=undoStack.length-1;i>=0;i--)if(undoStack[i].key)undoStack.splice(i,1)}
async function officeAction(a,v){
 try{
 switch(a){
 case 'workGroup':if(workHidden.has(v))workHidden.delete(v);else workHidden.add(v);render();break;
 case 'workDefaults':{const k='office.work.'+actor,old=localStorage.getItem(k);rememberChange({revert:()=>{if(old)localStorage.setItem(k,old);else localStorage.removeItem(k);workPreferences()}})}localStorage.setItem('office.work.'+actor,JSON.stringify({layout:superLayout,style:workStyle,hidden:[...workHidden],who:workWho}));note('Supervisor defaults saved');break;
 case 'taskUpdates':localStorage.setItem('cue.alerts2.'+actor,detailed()?'off':'on');detail(current,'Thread');break;
 case 'officeUndo':await undoOffice();break;
 case 'budget':await budget(qScope);break;
 case 'salaryAccess':await budget('',v);break;
 case 'expense':addExpense(v);break;
 case 'labor':laborForm();break;
 case 'grantBudget':grantForm();break;
 case 'revokeBudget':await ledgerSave({op:'revoke',id:v});await save(()=>{db.budgetInvites=db.budgetInvites?.filter(i=>i.id!==v)},()=>{},false,true);break;
 case 'lockLedger':lockAccounting();budgetView='';close();break;
 case 'rates':modal('Monthly salaries',db.people.map(n=>btn(E(n)+' · '+(ledgerData.rates.some(r=>r.name===n)?money(ledgerData.rates.find(r=>r.name===n).salary):'Set salary'),'setRate:'+n,'pickRow')).join(''));break;
 case 'setRate':setRate(v);break;
 case 'receipt':{const r=ledgerData.rows.find(r=>r.id===v);modal(r.item,'<img alt="Receipt" style="width:100%" src="'+E((await finance({op:'receipt',id:r.id})).receipt)+'">'+btn('Back to budget','budget:'+ledgerScope,'tab'));break}
 case 'reviewCost':{const r=ledgerData.rows.find(r=>r.id===v),photo=r.receipt?(await finance({op:'receipt',id:r.id})).receipt:'';officeForm(r.item,'<p>'+E(r.by)+' · '+money(r.price*r.qty)+'</p>'+(photo?'<img style="width:100%" src="'+E(photo)+'">':'')+(ledgerData.admin?'<label>Charge to<select name="scope">'+scopeOptions(r.scope)+'</select></label>':'<b>'+E(scopeName(r.scope))+'</b>'),x=>ledgerSave({op:'approve',id:v,scope:x.scope||r.scope}),r.request?'Approve request':'Approve expense');break}
 case 'removeCost':await ledgerSave({op:'remove',id:v});break;
 case 'recentTalk':detail(v,'Thread');break;
 case 'personEdit':personEditor(v);break;
 case 'staffInfo':staffProfile(v);break;
 case 'officeTeams':teamEditor(v);break;
 case 'newCalendar':officeForm('New calendar','<label>Name<input required name="label" maxlength="60"></label>',async x=>{const name=x.label.trim();if(!name||db.calendars?.some(c=>c.name.toLowerCase()===name.toLowerCase()))throw Error('Choose a unique calendar name');if(await save(()=>{(db.calendars||=[]).push({id:uid(),name,by:actor})})){hiddenCalendars.clear();close();note('Created '+name)}},'Create calendar');break;
 case 'addWorkMember':officeForm('Add to work calendar','<label>Department<select name="dept">'+opts(departments().filter(ownsDept))+'</select></label><label>Member<select name="member">'+opts(db.people)+'</select></label>',async x=>{if(!ownsDept(x.dept))return;if(await save(()=>{const list=teamMembers(x.dept);(db.teams||={})[x.dept]=[...new Set([...list,x.member])]}))close()},'Add member');break;
 case 'startWork':{const t=tget(v);if(!t||!(canPlan(t)||worksOn(t))||!work(t))break;document.querySelector('.deskPop')?.remove();if(await save(()=>{if(!assigned(t).length){t.owner=actor;t.assignees=[actor]}t.start=today();if(!t.due||t.due<t.start)t.due=t.start;t.status='In progress';db.messages.push(msg(v,'Started work','Planning'))}))if(dialogBox.open)detail(v,'Overview');break}
 default:return false
 }
 }catch(err){note(err.message)}return true
}
function cardBody(t){
 const area='My tasks',mode=viewLevel(area),f=customFlags(area),show=k=>mode==='Custom'?f[k]:mode==='Full'||k==='dates'||k==='status'||k==='project'&&mode==='Medium',image=coverPhoto(t)||t.profilePhoto;
 return '<article draggable="'+(worksOn(t)||canPlan(t))+'" data-moving="'+E(t.id)+'">'+(show('status')?statusControl(t):'')+'<button data-act="open:'+t.id+'">'+(image&&(mode==='Full'||localStorage.getItem(visualKey(area))==='on')?'<img class="dsLatest" style="max-height:'+imageSize(area)+'px" src="'+E(image.url)+'" alt="">':'')+'<b>'+E(t.title)+'</b>'+(tget(t.parent)?.parent?'<small>↳ '+E(tget(t.parent).title)+'</small>':'')+(db.tasks.some(c=>c.parent===t.id)?'<small>'+db.tasks.filter(c=>c.parent===t.id).length+' subtasks</small>':'')+(mode==='Medium'?taskMetadata(t,area):(show('project')||filter==='Department'||filter==='Team')&&filter!=='Project'?'<small style="color:'+col(t)+'">'+E(proj(t))+'</small>':'')+(!t.stageStep&&show('stage')?stageChip(t.stage):'')+((filter!=='Department'&&(show('dept')||filter==='Project'))?deptChips(t):'')+(show('duration')&&t.seconds?'<small>'+t.seconds+' s</small>':'')+(show('progress')&&db.tasks.some(c=>c.parent===t.id)?'<small>'+completion(t)+'% complete</small>':'')+(show('messages')&&taskMessages(t.id).some(humanMessage)?'<small>'+db.messages.filter(m=>m.task===t.id&&humanMessage(m)).length+' messages</small>':'')+'</button><footer>'+(unread(t.id).some(humanMessage)?'<button class="threadIndicator" data-act="taskchat:'+E(t.id)+'" title="Read new messages">'+I('chat')+'<i class="readDot"></i></button>':'')+'<button type="button" class="quickReply"  title="Reply" aria-label="Reply to '+E(t.title)+'" aria-expanded="false">'+I('chat')+'</button>'+(show('people')||mode==='Simple'&&filter==='Sent'?assigned(t).map(initialsBadge).join(''):'')+(show('supervisor')&&t.supervisor?' Sup. '+initialsBadge(t.supervisor):'')+(show('dates')?btn(t.status==='Complete'?doneLabel(t):t.due?fmt(t.due):'Unscheduled','schedule:'+t.id,'textbtn'):'')+'</footer><form class="dsInline" hidden data-reply-task="'+E(t.id)+'"><input placeholder="Reply…" aria-label="Message for '+E(t.title)+'"><button type="submit" aria-label="Send reply">↑</button></form></article>'
}
let workHidden=new Set(),workWho='',workStyle='Grouped';
function workDesk(){
 const depts=departments().filter(ownsDept),groups=depts.map(d=>({d,name:d,members:staffAt(d)})).concat((db.subteams||[]).filter(t=>depts.includes(t.dept)).map(t=>({...t,d:t.dept}))),active=groups.filter(g=>!workHidden.has(g.id||g.name));
 const entries=active.flatMap(g=>g.members.filter(n=>!workWho||n===workWho).map(n=>[g.d,n]));
 const unique=[...new Map(entries.map(pair=>[JSON.stringify(pair),pair])).values()];
 return '<section class="panel pad"><div class="officeBar"><select id="workStyle">'+opts(['Grouped','Overlay','Cards'],workStyle)+'</select><select id="workWho">'+option('','Everyone',workWho)+db.people.map(n=>option(n,n,workWho)).join('')+'</select>'+(depts.length?btn('Add member','addWorkMember','tab'):'')+btn('Set defaults','workDefaults','tab')+'</div><div class="officeBar">'+groups.map(g=>btn(E(g.name),'workGroup:'+(g.id||g.name),'tab '+(active.includes(g)?'sel':''))).join('')+'</div>'+(workStyle==='Overlay'?workWeek('',unique):workStyle==='Cards'?active.map(g=>'<h3>'+E(g.name)+'</h3>'+g.members.filter(n=>!workWho||workWho===n).map(staffSummary).join('')).join('')+listedProjects().filter(p=>!workWho||scopePeople('p/'+p.id).includes(workWho)).map(p=>'<h3>'+E(p.title)+' · '+average(projectTasks(p).filter(scored))+'</h3>'+boardOffice('p/'+p.id)).join(''):active.map(g=>'<h3>'+E(g.name)+'</h3>'+workWeek(g.d,g.members.filter(n=>!workWho||n===workWho).map(n=>[g.d,n]))+teamEditorLink(g.d)).join(''))+'</section>'
}
function workPreferences(){const s=JSON.parse(localStorage.getItem('office.work.'+actor)||'{}');workHidden=new Set(s.hidden||[]);workWho=s.who||'';workStyle=s.style||'Grouped';superLayout=s.layout||'Projects'}
workPreferences();
document.addEventListener('change',e=>{if(e.target.id==='workStyle'){workStyle=e.target.value;render()}if(e.target.id==='workWho'){workWho=e.target.value;render()}});
document.addEventListener('click',e=>{if(e.target.closest('#chatLog,#directLog,#taskLog,#replyLog')&&!e.target.closest('button,input,a,textarea,video,audio'))document.body.classList.toggle('readChat')});
