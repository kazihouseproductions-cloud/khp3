async function qFolderStore(s,handle){
 return new Promise((resolve,reject)=>{
 const req=indexedDB.open('qboard-folders',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('roots')
 req.onerror=()=>reject(req.error)
 req.onsuccess=()=>{const store=req.result.transaction('roots','readwrite').objectStore('roots'),op=handle===undefined?store.get(s):handle?store.put(handle,s):store.delete(s);op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error)}
 })
}
async function qFiles(s){
 const tasks=qTasks(s),isProject=s.startsWith('p/'),entries=[],catalog=[],urls=new Set(),maps={},scope=scopeName(s)
 if(isProject)tasks.push(tget(s.slice(2)))
 function addFile(r,team,category,task){
 if(!r?.url||!safeResource(r.url))return
 const path=[scope,isProject?team||'General':'',category,r.title||r.name||'Attachment'].filter(Boolean).join('/')
 const primary=entries.find(e=>e.url===r.url)
 if(primary){if(path!==primary.path&&!primary.references?.includes(path))(primary.references??=[]).push(path);return}
 entries.push({path,url:r.url,task:task?.id,source:task?.origin})
 }
 for(const d of db.projectDocs?.[s]||[])addFile(d,'Documents','Project')
 if(isProject)for(const f of db.folders||[]){
 if(f.project!==s.slice(2))continue
 const chain=[f.name],seen=new Set([f.id])
 let folder=f
 while(folder.parent&&!seen.has(folder.parent)){
 folder=db.folders.find(x=>x.id===folder.parent&&x.project===f.project)
 if(!folder)break
 seen.add(folder.id);chain.unshift(folder.name)
 }
 for(const r of f.files||[])addFile(r,'Folders',chain.join('/'))
 }
 for(const i of db.itemIndex?.[s]||[])for(const photo of i.pictures||[])addFile(photo,i.category,i.name)
 for(const t of tasks){
 for(const r of t.resources||[])addFile(r,r.team||t.team,r.category||'Resources',t)
 for(const r of [t.cover,t.profilePhoto,t.attachment])addFile(r,t.team,'Artwork',t)
 }
 if(!isProject)for(const r of db.departmentResources?.[scope]||[])addFile(r,scope,'Resources')
 for(const m of db.messages.filter(m=>!m.direct&&m.media)){
 const t=tasks.find(t=>taskIdsFor(m).includes(t.id))
 if(t||messageInChannel(m,isProject?boardChannelName(tget(s.slice(2))):scope))addFile({...m.media,title:m.media.name||m.text||m.kind},t?.team,'Thread files',t)
 }
 modal(scope+' · Files','<div class="qbStrip"><button class="tab" id="qConnect">Connect folder</button><button id="qForget" class="tab" hidden>Disconnect</button><button class="tab" id="qMap">Export map</button><label class="tab">Attach<input id="qAttach" type="file" hidden></label></div><small id="qFolderLabel">Choose a project or department folder on a mounted drive. Folder contents stay on this device.</small><input class="input" type="search" placeholder="Search folders and files" id="qSearch"><div id="qListing"></div>')
 const list=$('#qListing'),search=$('#qSearch'),label=$('#qFolderLabel'),connect=$('#qConnect'),forget=$('#qForget'),map=$('#qMap')
 let rootHandle,scan=0
 function paint(){
 const items=[...entries,...catalog].filter(x=>x.path.toLowerCase().includes(search.value.toLowerCase())).sort((a,b)=>a.path.localeCompare(b.path))
 list.innerHTML='<small>'+items.length+' files</small>'+items.slice(0,300).map((x,i)=>'<div class="qbEntry">'+I('projects')+'<span><small>'+E(x.path.split('/').slice(0,-1).join(' / '))+'</small>'+(x.localExport?'<a download="screenplay.cutroom" href="'+E(x.url)+'">'+E(scope)+'.cutroom</a>':x.url?'<a target="_blank" rel="noopener" href="'+E(safeResource(x.url))+'">'+E(x.path.split('/').pop())+'</a>':'<button data-local="'+i+'">'+E(x.file?.name||x.handle.name)+'</button>')+'</span>'+(x.task?btn('Task','open:'+x.task,'tab'):'')+'</div>').join('')+(items.length>300?'<small>Showing 300. Search to narrow results.</small>':'')
 list.onclick=async e=>{const x=items[e.target.dataset.local];if(!x)return;try{let file=x.file||await x.handle.getFile(),a=document.createElement('a');a.href=URL.createObjectURL(file);urls.add(a.href);a.download=file.name;a.click()}catch{note('Reconnect this folder to access the file.')}}
 }
 $('#modal').addEventListener('close',()=>{scan++;urls.forEach(x=>URL.revokeObjectURL(x))},{once:true})
 search.oninput=paint;paint()
 $('#qAttach').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;const r=await uploadMedia(f);officeForm('Attach file','<b>'+E(f.name)+'</b>'+(isProject?'<label>Department<select name="team">'+opts(departments(),tget(s.slice(2)).team)+'</select></label>':'')+'<label>Category<input required name="category" value="Resources"></label>',async x=>{if(await save(()=>{const dest=isProject?(tget(s.slice(2)).resources||=[]):((db.departmentResources||={})[scope]||=[]);dest.push({id:uid(),title:f.name,url:r.url,type:'File',team:x.team,category:x.category})}))qFiles(s)})}catch(err){label.textContent=err.message}}
 map.onclick=()=>{const a=document.createElement('a');a.download=scope.replace(/[^\p{L}\d]+/gu,'_')+'-map.json';a.href=URL.createObjectURL(new Blob([JSON.stringify({scope:s,title:scope,documents:db.projectDocs?.[s]||[],cards:db.deskCards?.[s]||[],folders:(db.folders||[]).filter(f=>isProject&&f.project===s.slice(2)),modules:maps,files:entries.map(x=>x.localExport?{path:x.path,module:'writer'}:x),folder:catalog.map(x=>x.path),links:tasks.filter(t=>t.origin).map(t=>({task:t.id,status:t.status,origin:t.origin}))},null,2)],{type:'application/json'}));urls.add(a.href);a.click()}
 async function scanRoot(dir){
 const num=++scan;catalog.length=0;forget.hidden=false;connect.textContent='Change folder';label.textContent='Reading '+dir.name+'…'
 async function walk(handle,prefix){
 for await(const h of handle.values()){
 if(num!==scan||!list.isConnected)return
 if(h.name.startsWith('.'))continue
 const path=prefix+'/'+h.name
 if(h.kind==='directory')await walk(h,path)
 else catalog.push({path,handle:h})
 }}
 await walk(dir,dir.name)
 if(scan===num){label.textContent=dir.name+' · '+catalog.length+' local files · Read only';paint()}
 }
 forget.onclick=async()=>{scan++;catalog.length=0;rootHandle=null;await qFolderStore(s,null);connect.textContent='Connect folder';forget.hidden=true;label.textContent='Folder disconnected';paint()}
 connect.onclick=async()=>{try{
 if(!window.showDirectoryPicker){const input=document.createElement('input');input.type='file';input.webkitdirectory=true;input.onchange=()=>{catalog.length=0;for(const file of input.files)catalog.push({file,path:file.webkitRelativePath});label.textContent=catalog.length+' local files · This session';forget.hidden=false;paint()};input.click();return}
 if(rootHandle&&connect.textContent==='Reconnect'&&await rootHandle.requestPermission({mode:'read'})==='granted')return await scanRoot(rootHandle)
 rootHandle=await window.showDirectoryPicker({mode:'read'});await qFolderStore(s,rootHandle);await scanRoot(rootHandle)
 }catch(e){if(e.name!=='AbortError')label.textContent=e.message}}
 map.disabled=true
 await Promise.all(Object.keys(qKinds).filter(k=>qOn(s,k)).map(async k=>{
 try{let {data}=await qApi(s,k,null,k==='flow');if(!data)return
 maps[k]={items:data.items,shots:data.shots}
 for(const c of data.shots||[])addFile({title:c.filename||c.name,url:c.url},'Animation','Shots/'+c.name)
 if(k==='writer'&&data.update){
 const url=URL.createObjectURL(new Blob([JSON.stringify({format:'cutroom-project',version:1,update:data.update})],{type:'application/json'}));urls.add(url)
 entries.push({path:scope+'/Writing/Scripts/'+scope+'.cutroom',url,localExport:true})
 }
 }catch{label.textContent='Could not read all module files.'}
 }))
 map.disabled=false;paint()
 try{rootHandle=await qFolderStore(s);if(rootHandle&&list.isConnected){forget.hidden=false;if(await rootHandle.queryPermission({mode:'read'})==='granted')await scanRoot(rootHandle);else connect.textContent='Reconnect'}}catch{label.textContent='Reconnect the folder to browse local files.'}
}
