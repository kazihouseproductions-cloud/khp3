function resourceTitle(name,url){
 if(name&&!/^https?:\/\//i.test(name))return name
 try{const u=new URL(url,location.origin),leaf=decodeURIComponent(u.pathname.split('/').filter(Boolean).pop()||'').replace(/[-_]+/g,' ')
 return leaf&&leaf.length<48&&!/^[a-zA-Z0-9]{16,}$/.test(leaf)?leaf+' · '+u.hostname:u.hostname.replace(/^www\./,'')}catch{return 'Resource'}
}
function safeResource(url){try{const u=new URL(url,location.origin);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}}
function resourceRows(id,search){
 const items=[];for(const t of db.tasks){if(id&&!(desc(t,id)||desc(tget(id),t.id)))continue;
 for(const r of t.resources||[])items.push({...r,task:t});
 for(const m of db.messages.filter(m=>!m.direct&&m.task===t.id&&m.media?.type?.startsWith('image/')))items.push({title:m.text||'Progress photo',url:m.media.url,type:'image',task:t});
 }const words=search.toLowerCase().trim().split(/\s+/);
 return conversationResources(id,words)+items.map(r=>({...r,kind:isPdf(r)?'PDF':r.type==='Link'?providerLabel(r.url):r.type})).filter(r=>words.every(w=>(r.title+' '+r.task.title+' '+r.kind).toLowerCase().includes(w))).map(r=>{const url=safeResource(r.url);if(!url)return '';const body=(r.type==='image'?'<img loading="lazy" alt="" src="'+E(url)+'">':'<span class="resourceMark">'+(r.kind==='PDF'?'PDF':I(r.type==='Link'?'link':'layers'))+'</span>')+'<div><b>'+E(resourceTitle(r.title,r.url))+'</b></div>';const entry=r.kind==='PDF'?'<button class="resourceItem" data-act="pdf:'+E(r.task.id+'|'+r.id)+'">'+body+'</button>':'<a class="resourceItem" href="'+E(url)+'" target="_blank" rel="noopener noreferrer" '+(r.type==='Document'?'download="'+E(r.filename||r.title)+'"':'')+'>'+body+'</a>';return r.id&&canPlan(r.task)?'<div class="sharedResource">'+entry+'<button type="button" data-resource-title="'+E(r.id)+'" data-task-id="'+E(r.task.id)+'">Rename</button></div>':entry}).join('')||'<p class="empty">No matching resources.</p>'
}
function resources(id=''){return '<div class="resourceTools"><input type="search" class="input" aria-label="Search resources" placeholder="Find by name, project or task" id="findResources">'+(id?btn('Add','addResource:'+id,'primary','plus'):'')+'</div><div id="resourceResults">'+resourceRows(id,'')+'</div>'}
function bindResources(id,host=document){const field=host.querySelector('#findResources');if(field)field.oninput=e=>host.querySelector('#resourceResults').innerHTML=resourceRows(id,e.target.value)}
function resourceLibrary(){page='Resources';close();window.scrollTo(0,0)}
function addResource(id){modal('Add resource','<form class="form" id="resourceForm"><small>'+E(tget(id).title)+'</small><label>Name<input name="label" placeholder="Character turnaround"></label><label>Attach a file<input type="file" name="file" accept="image/*,.pdf,.txt,.doc,.docx,.pptx,.xlsx,.csv"></label><label>Or paste a link<input type="url" name="url" placeholder="https://"></label><button class="primary">Save resource</button></form>');let f=$('#resourceForm');f.onsubmit=async e=>{e.preventDefault();const file=f.file.files[0],link=f.url.value.trim(),name=f.label.value.trim();if(!!file===!!link)return note('Choose one file or paste one link.');const button=f.querySelector('button');button.disabled=true;try{let record;if(file){const m=await uploadMedia(file);record={url:m.url,mime:m.type,type:m.type.startsWith('image/')?'image':'Document',title:name||file.name,filename:file.name}}else{if(!/^https?:\/\//i.test(link)||!safeResource(link))throw Error('Use an http or https link.');record={url:link,type:'Link',title:resourceTitle(name,link)}}
 if(await save(()=>{const t=tget(id);(t.resources||=[]).push({...record,id:uid(),by:actor})})){if(page==='Resources'||page==='Projects'&&selectedProject===id&&projectPanel==='Resources')close();else detail(id,'Resources');note('Resource saved')}}catch(err){note(err.message)}finally{button.disabled=false}}}

function conversationResources(id,words,messages=db.messages){
 const rows=[];
 for(const m of messages){
  if(m.direct&&!m.direct.includes(actor))continue;
  const tasks=taskIdsFor(m).map(tget).filter(Boolean);
  if(id&&!tasks.some(t=>desc(t,id)))continue;
  const context=m.direct?'Direct message':tasks[0]?.title||'# '+channelOf(m);
  const matches=text=>words.every(w=>(text+' '+context).toLowerCase().includes(w));
  if(m.pinned&&matches(m.text+' pinned message'))rows.push('<button class="resourceItem" data-act="commentAt:'+E(m.id)+'"><span class="resourceMark">'+I('chat')+'</span><div><b>'+E(m.text||'Pinned media')+'</b></div></button>');
  for(const [i,file] of (m.photos?.length?m.photos:[m.media].filter(Boolean)).entries())if(isSharedDoc(file)&&matches((file.filename||'Document')+' '+context))rows.push(docLink(m,file,i,'Document'));
  const links=[...new Set((m.text||'').match(/https?:\/\/[^\s<>"']+/gi)||[])].map(url=>url.replace(/[.,;!?]+$/,''));
  for(const url of new Set(links)){const safe=safeResource(url);if(!safe)continue;const host=new URL(safe).hostname,title=resourceTitle(m.linkTitles?.[url],url);
   if(!matches(title+' '+url))continue;
   rows.push('<div class="sharedResource"><a class="resourceItem" href="'+E(safe)+'" target="_blank" rel="noopener noreferrer"><span class="resourceMark">'+I('link')+'</span><div><b>'+E(title)+'</b></div></a><button type="button" data-link-message="'+E(m.id)+'" data-link-url="'+E(url)+'" aria-label="Edit link title">Title</button></div>')
  }
 }
 return rows.join('')
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-link-message]');if(!b)return;const m=db.messages.find(m=>m.id===b.dataset.linkMessage),url=b.dataset.linkUrl;if(!m||m.direct&&!m.direct.includes(actor))return;
 const p=pop(b,'Edit link title','<form class="form"><label>Link title<input required maxlength="160"></label><button class="primary">Save</button></form>'),f=p.querySelector('form'),field=f.querySelector('input');field.value=m.linkTitles?.[url]||new URL(url).hostname;field.focus();
 f.onsubmit=async ev=>{ev.preventDefault();if(!field.value.trim())return;if(await save(()=>{(m.linkTitles||={})[url]=field.value.trim()},()=>{})){p.remove();$('#findResources')?.dispatchEvent(new Event('input'));note('Title saved')}}
})

function isSharedDoc(f){return f&&/^(application|text)\//.test(f.type)&&/^\/media\/[0-9a-f-]{36}$/.test(f.url)}
function docLink(m,f,i,context=''){const title=f.filename||'Shared document',body='<span class="resourceMark">'+(f.type==='application/pdf'?'PDF':I('layers'))+'</span><div><b>'+E(title)+'</b><small>'+E(context||'Document')+'</small></div>';return f.type==='application/pdf'?'<button type="button" class="resourceItem" data-act="pdf:message|'+E(m.id)+'|'+i+'">'+body+'</button>':'<a class="resourceItem" href="'+E(f.url)+'" download="'+E(title)+'">'+body+'</a>'}

document.addEventListener('click',e=>{
 const anchor=e.target.closest('[data-resource-title]');if(!anchor)return;
 const task=tget(anchor.dataset.taskId),item=task?.resources?.find(r=>r.id===anchor.dataset.resourceTitle);if(!item||!canPlan(task))return;
 const panel=pop(anchor,'Rename resource','<form class="form"><label>Name<input name="title" required maxlength="160"></label><button class="primary">Save</button></form>'),form=panel.querySelector('form');form.elements.title.value=item.title;form.elements.title.focus();
 form.onsubmit=async event=>{event.preventDefault();const value=form.elements.title.value.trim();if(!value)return;if(await save(()=>{item.title=value},()=>{})){panel.remove();document.querySelectorAll('#findResources').forEach(f=>f.dispatchEvent(new Event('input')));note('Name saved')}}
});
