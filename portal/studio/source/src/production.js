const typeStages={Art:['Concept','Color','Final','Deliver','Idea'],'2D Animation':['Blocking','Animation','Tweaking','Final'],'Stop Motion':['Setup','Blocking','Animation','Final'],Maker:['Design','Build','Finish'],Costume:['Design','Fitting','Final']};
const standardStages=[...Object.entries(typeStages).flatMap(([type,names])=>names.map((name,i)=>[type,name,['#76559e','#237f93','#ce7344','#30835e'][i%4]])),['Animation','Blocking','#6378a2'],['Animation','Animation','#506cb2'],['Animation','Tweaking','#875799']];
function stages(){return [...standardStages,['Art','Layout','#755398'],['Art','Clean-up','#93654a'],...(db.customStages||[])].map(([type,name,color])=>{const key=type+' / '+name,v=db.stageLabels?.[key];return {type,name:v?.name||name,color:v?.color||color,key}})}
function stageChip(key){const s=stages().find(x=>x.key===key);return s?'<span class="stageChip" style="--stage:'+(/^#[a-f0-9]{6}$/i.test(s.color)?s.color:'#636c76')+'" title="'+E(s.key)+'">'+E(s.name)+'</span>':''}
function footageValue(raw){
 const s=String(raw||'').trim();if(!s)return 0;
 const pair=s.match(/^(\d+)\s*:\s*([0-5]?\d(?:\.\d+)?)$/);
 const value=pair?Number(pair[1])*60+Number(pair[2]):/^\d+(\.\d+)?$/.test(s)?Number(s):NaN;
 if(!Number.isFinite(value))throw Error('Use seconds or minutes and seconds, such as 90 or 1:30.');
 return value
}
function general64(){
 const all=stages()
 return option('','No stage')+[...new Set(all.map(s=>s.type))].map(type=>'<optgroup label="'+E(type)+'">'+all.filter(s=>s.type===type).map(s=>option(s.key,s.name)).join('')+'</optgroup>').join('')
}
function stageOptions(mode,selected,admin){
 const list=stages().filter(s=>s.type===mode);
 return list.map(s=>option(s.key,mode==='Custom'&&s.type!=='Custom'?s.key:s.name,selected)).join('')+(admin?option('+','Create stage…',!list.length?'+':''):'')
}
function productionFields(t={},creation=false){
 const admin=creation||canPlan(t),s=stages().find(s=>s.key===t.stage),mode=s?.type||t.taskType||'';
 return '<div class="productionFields">'+(creation?'':typeButtons(mode))+'<div class="two"><label '+(creation?'':'hidden style="display:none"')+'>Stage type<select name="stageMode">'+option('','General',mode)+[...new Set([...Object.keys(typeStages),...stages().map(x=>x.type),'Custom'])].map(m=>option(m,m,mode)).join('')+'</select></label><label class="stageChoices" '+(mode||creation?'':'hidden')+'>Stage<select aria-label="Stage" name="stageKey" data-create="'+(admin?'yes':'no')+'">'+(creation&&!mode?general64():stageOptions(mode,t.stage,admin))+'</select></label></div><div class="newStage" hidden><label>Stage name<input name="stageName" maxlength="50"></label><label>Color<input type="color" name="stageColor" value="#77658e"></label><button type="button" class="tab" data-addstage>Add stage</button></div>'+(admin?'<div class="two"><label>Cost<input name="cost59" type="number" min="0" step="any" value="'+E(t.cost59??'')+'"></label><label>Level<select style="max-width:90px" name="level" data-level onchange="this.dataset.level=this.value" data-initial="'+E(t.level||'')+'">'+option('','Choose')+[1,2,3,4].map((n,i)=>'<option style="color:'+['#238448','#968212','#c36d0a','#bf2a32'][i]+'" value="'+n+'" '+(+t.level===n?'selected':'')+'>L'+n+'</option>').join('')+'</select></label><label>Video duration<input name="footage" value="'+E(t.seconds||'')+'" aria-label="Video duration in seconds" '+(t.status==='Complete'?'disabled':'')+'></label></div><label class="pictureField">Profile picture<span>'+(t.profilePhoto?'<img alt="Current task picture" src="'+E(t.profilePhoto.url)+'">':'')+'<input type="file" name="picture" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"></span></label>'+episodeFields(t):'')+'</div>'
}
document.addEventListener('change',e=>{
 const wrap=e.target.closest('.productionFields');if(!wrap)return;
 const form=e.target.form,el=form.elements;
 if(form.id==='capture'){
  if(e.target.name==='stageMode'){
   el.stageKey.innerHTML=el.stageMode.value?stageOptions(el.stageMode.value,'',true):general64()
  }
  if(e.target.name==='stageKey'&&!el.stageMode.value&&el.stageKey.value){
   const chosen=el.stageKey.value,stage=stages().find(v=>v.key===chosen)
   if(stage){el.stageMode.value=stage.type;el.stageKey.innerHTML=stageOptions(stage.type,chosen,true)}
  }
  wrap.querySelector('.newStage').hidden=el.stageKey.value!=='+'
 }else if(e.target.name==='stageMode'){wrap.querySelectorAll('[data-type]').forEach(x=>x.classList.toggle('sel',x.dataset.type===(el.stageMode.value||'General')));wrap.querySelector('.stageChoices').hidden=!el.stageMode.value;el.stageKey.innerHTML=(form.classList.contains('inlineProduction')?'<option value="" selected disabled>Choose stage</option>':'')+stageOptions(el.stageMode.value,'',el.stageKey.dataset.create==='yes');if(form.classList.contains('inlineProduction'))el.stageKey.value=''}
 if(['stageMode','stageKey'].includes(e.target.name))wrap.querySelector('.newStage').hidden=!el.stageMode.value||el.stageKey.value!=='+';
 if(e.target.name==='picture'&&e.target.files[0]){const file=e.target.files[0],reader=new FileReader();reader.onload=()=>{if(e.target.files[0]!==file)return;const holder=e.target.parentElement,img=holder.querySelector('img')||document.createElement('img');img.alt='Selected task picture';img.src=reader.result;holder.prepend(img)};reader.readAsDataURL(file)}
});
function productionValues(form,admin){
 const el=form.elements,mode=el.stageMode.value,key=mode?el.stageKey.value:'',values={stage:key,taskType:mode,...episodeValues(form)};let custom=null;
 if(mode&&!key)throw Error('Choose a stage or select No stage.');
 if(key==='+'){if(!admin)throw Error('Choose an existing stage.');const name=el.stageName.value.trim();if(!name)throw Error('Enter a stage name.');custom=[mode,name,el.stageColor.value];values.stage=mode+' / '+name}
 if(admin&&el.cost59)values.cost59=el.cost59.value===""?null:Number(el.cost59.value);if(admin&&el.level)values.level=el.level.value;if(admin)values.seconds=footageValue(el.footage.value);
 return {values,custom}
}
async function attachProfilePicture(form,values){
 const field=form.elements.picture,file=field?.files[0];if(!file)return;
 if(!file.type.startsWith('image/'))throw Error('Choose an image file.');
 if(field.uploadFile!==file){field.uploadFile=file;field.uploadPromise=uploadMedia(file).catch(err=>{field.uploadFile=null;throw err})}
 values.profilePhoto=await field.uploadPromise
}
function rememberStage(custom){if(custom&&!stages().some(s=>s.key===custom[0]+' / '+custom[1]))(db.customStages||=[]).push(custom)}
const directStage=t=>manages(t)||t.stageOwner===actor;
function productionSummary(t){
 const pending=(t.stageRequests||[]).filter(r=>r.state==='Pending');
 const history=(t.stageHistory||[]).slice(-6).reverse();
 const stg=stages().find(s=>s.key===t.stage);return '<details class="productionMore"><summary>Production details</summary>'+supervisorSwitch(t)+'<form class="form inlineProduction" data-id="'+t.id+'">'+productionFields(t)+(stg&&canPlan(t)?'<details><summary>Edit stage</summary><label>Stage name<input data-stage-name value="'+E(stg.name)+'" maxlength="50"></label><label>Color<input type="color" data-stage-color value="'+E(stg.color)+'"></label></details>':'')+((db.calendars||[]).length&&canPlan(t)?calendarChoice(t.calendarId):'')+'</form></details>'+pending.map(r=>'<div class="stageRequest"><span>'+E(r.by)+' requested '+E(r.stage||'removing the stage')+'</span>'+(manages(t)?btn('Approve','stageYes:'+t.id+'|'+r.id,'tab')+btn('Decline','stageNo:'+t.id+'|'+r.id,'tab'):'')+'</div>').join('')+(history.length?'<details class="stageHistory"><summary>Stage history</summary>'+history.map(h=>'<p>'+E(h.to||'No stage')+' · '+E(h.by)+' · '+E(stamp(h.time))+'</p>').join('')+'</details>':'')
}
function setStage(t,key,by){if(key===(t.stage||''))return;t.stageHistory||=[];t.stageHistory.push({from:t.stage||'',to:key,by,seconds:t.seconds||0,people:t.stageOwner?[t.stageOwner]:assigned(t),time:new Date().toISOString()});t.stage=key;if(!key)t.stageOwner=''}
function productionEdit(id){
 const t=tget(id);if(!t)return;const admin=canPlan(t),direct=directStage(t);
 modal('Production details','<form class="form" id="productionEdit">'+productionFields(t)+'<button class="primary">'+(direct?'Save':'Request stage change')+'</button></form>');
 const form=$('#productionEdit');form.onsubmit=async e=>{e.preventDefault();let input;try{input=productionValues(form,admin)}catch(err){return note(err.message)}
 const {values,custom}=input,key=values.stage,changed=key!==(t.stage||'');
 if(t.status==='Complete'&&changed)return note('This delivery is already finalized.');
 if(!admin&&!changed)return note('Choose a new stage.');
 if(form.dataset.submitting)return;form.dataset.submitting='1';try{if(admin)await attachProfilePicture(form,values)}catch(err){delete form.dataset.submitting;return note(err.message)}
 if(await save(()=>{rememberStage(custom);if(admin){t.seconds=values.seconds;if(values.profilePhoto)t.profilePhoto=values.profilePhoto;}
 if(changed){if(direct){setStage(t,key,actor);db.messages.push(msg(id,'Stage changed to '+(key||'none'),'Stage'))}else{t.stageRequests||=[];t.stageRequests=t.stageRequests.filter(r=>r.state!=='Pending'||r.by!==actor);t.stageRequests.push({id:uid(),by:actor,from:t.stage||'',stage:key,state:'Pending'});db.messages.push({...msg(id,'Requested stage '+(key||'none'),'Stage request'),to:t.supervisor})}}

 })){detail(id);note(changed&&!direct?'Request sent to supervisor':'Saved')}delete form.dataset.submitting}
}
async function resolveStage(key,approve){
 const [id,rid]=key.split('|'),t=tget(id),r=t?.stageRequests?.find(r=>r.id===rid&&r.state==='Pending');if(!r||!manages(t))return;
 if(approve&&(t.status==='Complete'||r.from!==(t.stage||'')))return note('The task changed. Decline this request and request the current stage.');
 if(await save(()=>{if(approve)setStage(t,r.stage,actor);r.state=approve?'Approved':'Declined';db.messages.push({...msg(id,r.state+' stage request from '+r.by,'Stage'),to:r.by})}))detail(id)
}
function stageQueue(){const items=db.tasks.filter(t=>manages(t)&&t.stageRequests?.some(r=>r.state==='Pending'));return items.length?'<section class="panel pad"><h3>Stage requests</h3>'+items.map(t=>btn(E(t.title),'open:'+t.id,'pickRow')).join('')+'</section>':''}
function footageStats(person){
 const totals=new Map(),byStage=new Map();let total=0;
 for(const t of db.tasks){if(t.status!=='Complete'||!t.seconds)continue;const people=t.deliveryStageOwner?[t.deliveryStageOwner]:t.finalAssignees?.length?t.finalAssignees:assigned(t);if(!people.includes(person))continue;
 const sec=t.seconds/people.length,month=(t.submitted||t.due||'Undated').slice(0,7),stage=t.deliveryStage||t.stage||'No stage';total+=sec;totals.set(month,(totals.get(month)||0)+sec);byStage.set(stage,(byStage.get(stage)||0)+sec)}
 const passes=new Map();for(const t of db.tasks)for(const h of t.stageHistory||[]){if(!h.from||!h.to||!h.seconds||!h.people?.includes(person))continue;passes.set(h.from,(passes.get(h.from)||0)+h.seconds/h.people.length)}
 if(!total&&!passes.size)return '';const fmtSec=n=>Number(n.toFixed(2))+' s',max=Math.max(...totals.values());
 return '<section class="panel pad footageStats"><h3>Footage delivered</h3><strong>'+fmtSec(total)+'</strong>'+[...totals].sort(([a],[b])=>a.localeCompare(b)).map(([m,v])=>'<div><span>'+E(m)+'</span><progress max="'+max+'" value="'+v+'"></progress><b>'+fmtSec(v)+'</b></div>').join('')+[...byStage].map(([k,v])=>'<small>'+E(k)+' · '+fmtSec(v)+'</small>').join('')+(passes.size?'<h4>Stage handoffs</h4>'+[...passes].map(([k,v])=>'<small>'+E(k)+' · '+fmtSec(v)+'</small>').join(''):'')+'</section>'
}
function calendarUndo(){return '<button class="tab calUndo" data-act="undoMove" aria-label="Undo last calendar move" '+(lastMove?.by===actor?'':'disabled')+'>'+I('revert')+' Undo</button>'}
