// Panel visibility and ordering are personal. Adding a panel creates a shared source.
const pjHiddenKey=s=>'desk.panels.hidden/'+actor+'/'+s
function pjHidden(s){
 const state=localStorage[pjHiddenKey(s)]
 return state?JSON.parse(state):s.startsWith('p/')&&localStorage['overview/'+actor+s.slice(2)]==='hide'?{Overview:'Overview'}:{}
}
function pjRestoreOptions(s,hidden){
 return Object.keys(hidden).length?'<div class="pjPath"><small>Restore</small>'+Object.entries(hidden).map(([k,n])=>'<button type="button" class="tab" data-restore-panel="'+E(k)+'" data-space="'+E(s)+'">'+E(n)+'</button>').join('')+'</div>':''
}
function pjReveal(key){
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const d=document.querySelector('[data-pj-key="'+CSS.escape(key)+'"]')
  if(!d)return
  if(d.tagName==='DETAILS')d.open=true
  d.scrollIntoView({block:'center',behavior:'smooth'})
  d.animate([{boxShadow:'0 0 0 3px #98be61'},{boxShadow:'0 0 0 0 transparent'}],{duration:1800})
 }))
}
function pjPanel(s,key,name,body){
 if(pjHidden(s)[key])return ''
 const open=boardFoldStates.get((openDept?'department:'+openDept:'project:'+selectedProject)+'|'+key)??true
 return '<details class="boardModule" data-space="'+E(s)+'" data-pj-key="'+E(key)+'" '+(open?'open':'')+'><summary><span>'+E(name)+'</span><button type="button" class="pjRemove" title="Remove panel from my dashboard" aria-label="Remove '+E(name)+' panel">×</button></summary><div>'+body+'</div></details>'
}
function pjPerson(n){
 return n?'<button type="button" class="pjMember" title="'+E(n)+'" data-act="staffInfo:'+E(n)+'">'+initialsBadge(n)+'</button>':''
}
function projectDepartments52(p){
 if(!p)return []
 const linked=(db.subteams||[]).filter(t=>p.roster?.includes('Team/'+t.id)).map(t=>t.dept)
 const specified=[...(p.departments||[]),...(p.divisions||[]),...linked]
 const legacy=!specified.length&&!p.configured52
 const names=legacy?[p.team,...projectTasks(p).flatMap(taskDepts)]:specified
 return [...new Set(names.filter(d=>d&&!db.deleted49?.includes(d)))]
}
function projectInfo(p){
 const supervisor=p.supervisor?'<span class="sup43">Supervisor '+pjPerson(p.supervisor)+'</span>':''
 const jobs=projectTasks(p)
 const links=projectDepartments52(p).map(d=>{
  const teams=projectTeams52(p,d),ids=new Set(teams.map(t=>t.id))
  const people=new Set([...(p.projectTeams||[]).filter(t=>t.dept===d).flatMap(t=>t.members||[]),...teams.flatMap(t=>t.members||[]),...jobs.filter(t=>taskDepts(t).includes(d)||ids.has(t.subteamId)).flatMap(assigned),...(p.projectMembers||[]).filter(n=>teamMembers(d).includes(n))])
  people.delete(p.supervisor);people.delete(undefined);people.delete('')
  return '<span class="dept54">'+'<button class="textbtn" style="color:'+depColor(d)+'" data-visit46="'+E(d)+'">'+E(d)+'</button><span class="faces54">'+[...people].map(pjPerson).join('')+'</span></span>'
 })
 return '<div class="pjInfo pjPath">'+supervisor+links.join('')+'</div>'
}
function projectTeams52(p,d){
 return (db.subteams||[]).filter(t=>t.dept===d&&(!p||p.roster?.includes('Team/'+t.id)||p.teamIds52?.includes(t.id)||projectTasks(p).some(j=>j.subteamId===t.id)))
}
function panelDirectory(s,p){
 const dept=s.slice(2),key=sessionStorage['focus/'+dept]||'',pref='dir42/'+actor+s,lead=qLead(s),rights=rights43(s,key),tab=!p&&!key?sessionStorage[pref+'tab']||'All':'All'
 const files=(db.folders||[]).filter(f=>f.project===(p?p.id:s))
 const folder=files.find(f=>'f:'+f.id===key),trail=[]
 for(let f=folder;f&&!trail.includes(f);f=files.find(v=>v.id===f.parent))trail.unshift(f)
 const path=folder?(trail[0].branch||''):key
 const list=localStorage[pref]==='list',name=scopeName(s),rows=[]
 const jump=(v,n)=>'<button class="textbtn" data-go42="'+E(v)+'">'+E(n)+'</button>'
 const ancestors=p?deskAncestors(p).reverse().map(tget).filter(t=>t&&visibleProjects().includes(t)):[]
 const crumb=ancestors.map(t=>btn(E(t.title),'workspaceProject:'+t.id,'textbtn')).concat(jump('',name))
 const entry=(n,type,action,id='',target='')=>rows.push('<article title="'+E(n)+'" draggable="'+!!((lead||rights.role==='Editor')&&id)+'" data-id42="'+E(id)+'" '+(target?'data-target42="'+E(target)+'"':'')+' data-name42="'+E(n)+'">'+action+'<small>'+E(type)+'</small></article>')
 const dir=(n,k,id='')=>entry(n,'Folder',jump(k,n),id,k)
 const inventory=qOn(s,'writer')?db.itemIndex?.[s]||[]:[]
 const dirs=projectDepartments52(p)
 if(p&&path.startsWith('d:')&&!dirs.includes(path.slice(2)))crumb.push(jump('docs','Resources'))
 if(p&&path.startsWith('t:')){const d=db.subteams?.find(t=>t.id===path.slice(2))?.dept;if(d)crumb.push(jump('d:'+d,d))}
 const teams=projectTeams52(p,p?path.slice(2):dept)
 if(!key){
  if(p){
   for(const t of visibleProjects().filter(t=>!t.standalone&&!t.archived&&t.projectParent===p.id).sort((a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true})))entry(t.title,t.structureType||'Project',btn(E(t.title),'workspaceProject:'+t.id,'textbtn','projects'))
   for(const d of dirs)dir(d,'d:'+d)
   dir('Teams','teams')
  }else if(tab==='All')dir('Teams','teams');else if(tab==='Teams')for(const t of teams)dir(t.name,'t:'+t.id)
  if(tab==='All')dir('Tasks','tasks')
  if(tab==='All')dir('Resources','docs')
  for(const k of Object.keys(qKinds))if(['Modules','All'].includes(tab)&&qOn(s,k)){
   const title=qConfig(s).names42?.[k]||name+(k==='writer'&&p&&type49(p)==='Series'?' Bible':'')
   entry(title,qKinds[k],deskOpen(s,k,title)+(lead?'<button title="Rename file" data-rename42="'+k+'">✎</button>':''))
  }
 }
 if(path==='teams'||path.startsWith('pt:')||!p&&path.startsWith('t:'))crumb.push(jump('teams','Teams'))
 if(key==='teams'){
 if(p){for(const [i,t] of (p.projectTeams||[]).entries())dir(t.name,'pt:'+i);for(const d of dirs)for(const t of projectTeams52(p,d))dir(t.name,'t:'+t.id)}
 else for(const t of teams)dir(t.name,'t:'+t.id)
 }
 if(path&&path!=='teams'&&!path.startsWith('f:'))crumb.push(jump(path,path==='docs'?'Resources':path==='tasks'?'Tasks':path.startsWith('t:')?db.subteams?.find(t=>t.id===path.slice(2))?.name:path.startsWith('pt:')?p?.projectTeams?.[+path.slice(3)]?.name:path.slice(2)))
 if(key==='tasks')for(const t of qTasks(s))entry(t.title,proj(t),btn(E(t.title),'open:'+t.id,'textbtn','tasks'),'task:'+t.id)
 if(p&&key==='docs'){
  const paths=[...files.map(f=>f.branch),...(db.resources42?.[s]||[]).map(r=>r.dir),...db.tasks.filter(t=>t.moduleParent===p.id).map(t=>t.dir42)]
  const extra=new Set([...inventory.map(i=>i.category),...paths.filter(v=>v?.startsWith('d:')).map(v=>v.slice(2))])
  for(const d of extra)if(d&&!dirs.includes(d))dir(d,'d:'+d)
 }
 if(key.startsWith('d:')){
  for(const [i,t] of (p?.projectTeams||[]).entries())if(t.dept===key.slice(2))dir(t.name,'pt:'+i)
  for(const t of teams)dir(t.name,'t:'+t.id)
  for(const i of inventory.filter(i=>i.category===key.slice(2)))entry(i.name,i.category,'<button class="textbtn" data-asset42="'+E(i.id)+'">'+E(i.name)+'</button>')
 }
 if(key.startsWith('t:')||p&&key.startsWith('pt:')){
  const t=key.startsWith('t:')?db.subteams?.find(t=>t.id===key.slice(2)):p.projectTeams?.[+key.slice(3)]
  for(const n of t?.members||[])entry(n,'Member',pjPerson(n))
 }
 if(!p&&!folder&&key!=='teams'&&['All','Tasks','Resources'].includes(tab))for(const t of qTasks(s).filter(t=>!key||t.subteamId===key.slice(2))){
  if(tab!=='Resources'&&(key||tab==='Tasks'))entry(t.title,proj(t),btn(E(t.title),'open:'+t.id,'textbtn','tasks'),'task:'+t.id)
  if(tab!=='Tasks')for(const r of [...(t.resources||[]),...(t.origin?.pictures||[])])if(r.url)entry(r.title||r.name||t.title,'Linked asset','<a target="_blank" rel="noopener" href="'+E(safeResource(r.url))+'">'+E(r.title||r.name||t.title)+'</a>')
 }
 for(const f of trail)crumb.push(jump('f:'+f.id,f.name))
 for(const f of files)if(tab==='All'&&(f.parent?'f:'+f.parent:f.branch||'')===key)dir(f.name,'f:'+f.id,f.id)
 if(['Modules','All'].includes(tab))for(const t of db.tasks.filter(t=>t.standalone&&t.moduleParent===(p?p.id:s)&&(t.dir42||'')===key&&qOn('p/'+t.id,t.standalone)))entry(t.title,t.tool42||qKinds[t.standalone],module43(t),'m:'+t.id)
 for(const r of db.resources42?.[s]||[])if(r.dir===key&&['All',r.task?'Tasks':r.module?'Modules':'Resources'].includes(tab)){
 const src=r.proxy?db.resources42?.[s]?.find(x=>x.id===r.proxy)||r:r,t=tget(r.task||r.module),n=t?.title||src.name
 entry(n,r.type||'File',image50(src)?'<button class="image50" data-image50="'+E(src.id)+'"><img src="'+E(safeResource(src.url))+'" alt="">'+E(n)+'</button>':r.note?'<button class="textbtn" data-note43="'+E(r.id)+'">'+E(n)+'</button>':r.task&&t?btn(E(n),'open:'+t.id,'textbtn','tasks'):r.module&&t?module43(t):r.asset?'<button class="textbtn" data-asset42="'+E(r.asset)+'">'+E(n)+'</button>':'<a target="_blank" rel="noopener" href="'+E(safeResource(src.url||''))+'">'+E(n)+'</a>','r:'+r.id)
 }
  for(const r of folder?.files||[])entry(r.title,'File','<a target="_blank" rel="noopener" href="'+E(safeResource(r.url))+'">'+E(r.title)+'</a>')
 const inherited=ancestors.filter(t=>qOn('p/'+t.id,'writer')).map(t=>deskOpen('p/'+t.id,'writer',t.title+' Bible')).join(' ')
 const controls=['writer','flow'].filter(k=>qOn(s,k)).map(k=>'<a title="Open '+qKinds[k]+'" target="_blank" rel="noopener" href="'+E(qUrl(s,k))+'">'+icon43(qKinds[k])+'</a>').join('')+(p&&canPlan(p)?btn('Edit','qsConfig:'+s,'textbtn')+btn(p.archived?'Restore':'Archive','archiveProject:'+p.id,'textbtn'):'')+(lead?btn('⚙','qsSetup:'+s,'gear43'):pjRestoreOptions(s,pjHidden(s)))
 return '<section class="pjDir drive42" data-pj-key="Directory" data-s42="'+E(s)+'"><div class="pjPath path44"><button data-collapse42 aria-expanded="'+(!localStorage[pref+'/closed'])+'">Directory</button><b style="margin-right:auto">'+(crumb.length>5?[crumb[0],'<details class="crumb43"><summary>…</summary><div>'+crumb.slice(1,-3).join('')+'</div></details>',...crumb.slice(-3)]:crumb).join(' / ')+'</b>'+controls+'</div><div '+(localStorage[pref+'/closed']?'hidden':'')+'><div class="pjPath ops44"><button data-back54 title="Previous folder" aria-label="Previous folder">←</button><input type="search" placeholder="Find in this folder"><button data-list42 aria-label="'+(list?'Show icons':'Show list')+'" title="'+(list?'Show icons':'Show list')+'"><svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round">'+(list?[2,11].flatMap(x=>[2,11].map(y=>'<rect x="'+x+'" y="'+y+'" width="7" height="7" rx="1.5"/>')).join(''):'<path d="M3 4h1M3 10h1M3 16h1M8 4h10M8 10h10M8 16h10"/>')+'</svg></button>'+(lead||rights.role==='Editor'?'<button data-new42 title="New folder">'+toolIcon49(0)+'</button>':'')+(lead||rights.upload||rights.role==='Editor'?'<label class="tab" title="Upload files">'+toolIcon49(1)+'<input hidden multiple type="file"></label>':'')+(lead||rights.modules?'<button data-module42 title="New module">'+toolIcon49(2)+'</button>':'')+'<button data-share43>Share</button><button data-library43>Library</button>'+(!p&&!key?['All','Tasks','Resources','Teams','Modules'].map(n=>'<button data-tab43="'+n+'" class="tab '+(tab===n?'sel':'')+'">'+n+'</button>').join(''):'')+(key==='teams'&&lead?btn('Manage teams',p?'qsTeam:'+s:'deptTeams:'+dept,'tab'):'')+(key==='teams'&&p&&lead?btn('Create team','qsCreateTeam:'+s,'tab','plus'):'')+(folder&&p?btn('Manage','qsFolder:'+folder.id,'textbtn'):'')+'</div><div class="driveBody42"><div class="rows42 '+(list?'list42':'')+'">'+(rows.join('')||'<small>Empty folder</small>')+'</div><div class="meta42" hidden></div></div>'+(inherited?'<div class="pjPath">Inherited resources '+inherited+'</div>':'')+(key==='docs'?deskDocs(s):'')+'</div></section>'
}
const tools42={Script:'writer',Storyboard:'flow',Edit:'flow','Mood board':'writer',Sheets:'writer',Word:'writer',Slides:'writer','Studio inventory':'writer','Picture breakdown':'writer',Organizer:'writer',Cutroom:'writer',SceneFlow:'flow'}
function launch42(t){
 const mode=t.tool42?.toLowerCase()
 return deskOpen('p/'+t.id,t.standalone,t.title,mode==='mood board'?{board:'main'}:mode?{mode}:{})
}
let filter43=''
function icon43(tool){
 const [color,path]=({
 Script:['#a07040','M5 3h14v18H5z M8 8h8M8 12h5M8 16h7'],
 Storyboard:['#8553ba','M2 4h20v16H2z M12 4v16M2 12h20'],
 Edit:['#c04d6c','M3 5h18v14H3z M10 9l5 3-5 3z'],
 'Mood board':['#df7c30','M3 4h18v16H3z M3 16l6-6 5 5 3-3 4 4M16 8h1'],
 Sheets:['#218465','M3 4h18v16H3z M3 9h18M3 14h18M9 4v16'],
 Word:['#3477ca','M3 6l5 13 4-10 4 10 5-13'],
 Slides:['#bd8c0e','M3 3h18v13H3z M12 16v5M8 21h8M7 12l4-4 3 3 3-3'],
 'Studio inventory':['#207864','M3 4h18v16H3z M3 9h18 M3 14h18 M9 9v11'],'Picture breakdown':['#8754b4','M3 3h18v18H3z M6 7h5v6H6z M14 11h4v6h-4z'],Organizer:['#188990','M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0']
 })[tool]||[]
 return color?'<svg class="ico43" style="color:'+color+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>':qBadge(tools42[tool])
}
function href43(t){
 const mode=t.tool42?.toLowerCase()
 return qUrl('p/'+t.id,t.standalone)+'&'+new URLSearchParams(mode==='mood board'?{board:'main'}:mode?{mode}:{})
}
function module43(t){
 if(!qOn('p/'+t.id,t.standalone))return ''
 return btn(icon43(t.tool42||qKinds[t.standalone])+E(t.title),'qsInfo43:'+t.id,'textbtn file43')+'<a href="'+E(href43(t))+'" title="Open in new tab" target="_blank" rel="noopener">↗</a>'
}
function scopes43(){return [...visibleProjects().filter(t=>!t.inboxFor).map(t=>'p/'+t.id),...departments().map(d=>'d/'+d)]}
function folders43(s){
 if(!s)return [['','General']]
 const p=s.startsWith('p/')&&tget(s.slice(2)),fs=(db.folders||[]).filter(f=>f.project===(p?p.id:s))
 const opts=[['','Root'],['teams','Teams'],['docs','Resources'],...[...new Set([...(p?.divisions||[]),...(p?projectTasks(p).flatMap(taskDepts):[]),...(db.itemIndex?.[s]||[]).map(i=>i.category)])].filter(Boolean).map(d=>['d:'+d,d]),...(p?.projectTeams||[]).map((t,i)=>['pt:'+i,'Teams / '+t.name]),...(db.subteams||[]).filter(t=>p?optsDept(t):t.dept===s.slice(2)).map(t=>['t:'+t.id,t.dept+' / '+t.name])]
 function optsDept(t){return p.divisions?.includes(t.dept)||projectTasks(p).some(a=>taskDepts(a).includes(t.dept))}
 for(const f of fs){const trail=[];for(let a=f;a&&!trail.includes(a);a=fs.find(v=>v.id===a.parent))trail.unshift(a)
 opts.push(['f:'+f.id,[opts.find(([k])=>k===trail[0].branch)?.[1],...trail.map(a=>a.name)].filter(n=>n&&n!=='Root').join(' / ')])}
 return opts
}
function new42(s='',tool='Mood board'){
 const destinations=[['','','General'],...scopes43().flatMap(a=>folders43(a).map(([k,n])=>[a,k,breadcrumb44(a)+(k?' / '+n:'')]))]
 const path=sessionStorage['focus/'+s.slice(2)]||''
 const idx=Math.max(0,destinations.findIndex(([a,k])=>a===s&&k===path),destinations.findIndex(([a])=>a===s))
 const f=officeForm('New module','<div class="choose44">'+Object.keys(tools42).map(n=>'<button type="button" title="'+E(n)+'" data-tool44="'+E(n)+'">'+icon43(n)+E(n)+'</button>').join('')+'</div><input type="hidden" name="tool"><label>Name<input required name="label"></label><label>Save in<select name="place">'+destinations.map((a,i)=>option(String(i),a[2],String(idx))).join('')+'</select></label>',async x=>{
 const [scope,dir]=destinations[+x.place];x.scope=scope;x.dir=dir
 if(!x.label.trim())throw Error('Enter a name')
 if(x.scope&&!qLead(x.scope)&&!rights43(x.scope,x.dir).modules)throw Error('Ask the lead for module access or choose General.')
 const t={id:uid(),title:x.label.trim(),standalone:tools42[x.tool],tool42:x.tool,moduleParent:x.scope.startsWith('p/')?x.scope.slice(2):x.scope,dir42:x.dir,parent:'',inboxFor:actor,creator:actor,owner:actor,supervisor:actor,team:'',status:'In progress',start:'',due:''}
 const win=window.open('about:blank','_blank');if(win)win.opener=null
 try{if(!await save(()=>{db.tasks.push(t);if(x.scope)sessionStorage['dir42/'+actor+x.scope+'tab']='All'})){win?.close();return}
 filter43='';if(win){win.location.replace(href43(t));close()}else modal('Open '+t.tool42,launch42(t))
 }catch(e){win?.close();throw e}
 },'Create & open')
 const {place,label,tool:kind}=f.elements
 let custom=false;label.oninput=()=>custom=true
 function name(){const a=destinations[+place.value]?.[0];if(!custom)label.value=a?scopeName(a):'Untitled '+kind.value}
 function pick(n){kind.value=n;for(const b of f.querySelectorAll('[data-tool44]'))b.setAttribute('aria-pressed',String(b.dataset.tool44===n));name()}
 for(const b of f.querySelectorAll('[data-tool44]'))b.onclick=()=>pick(b.dataset.tool44)
 place.onchange=name;pick(tool)
}
function breadcrumb44(s){
 if(!s.startsWith('p/'))return scopeName(s)
 const p=tget(s.slice(2))
 return [...deskAncestors(p)].reverse().map(tget).filter(t=>t&&visibleProjects().includes(t)).map(t=>t.title).concat(p.title).join(' / ')
}
function hub43(s){
 const tools=Object.keys(tools42),parent=s.startsWith('p/')?s.slice(2):s
 const files=db.tasks.filter(t=>t.standalone&&qOn('p/'+t.id,t.standalone)&&(t.moduleParent||'')===parent&&(parent||t.owner===actor||db.access43?.['p/'+t.id]?.['']?.[actor]))
 const tile=(n,k,url,id='')=>'<article title="'+E(n+' · '+k)+'" data-type="'+E(k)+'" data-file44="'+E(id)+'"><a href="'+E(url)+'" target="_blank" rel="noopener">'+icon43(k)+'<span>'+E(n)+'</span></a></article>'
 const apps=s?Object.keys(qKinds).filter(k=>qOn(s,k)).map(k=>tile(qConfig(s).names42?.[k]||scopeName(s)+(k==='writer'&&tget(parent)?.structureType==='Series'?' Bible':''),qKinds[k],qUrl(s,k))).join(''):''
 return '<div class="tools49">'+tools.filter(n=>!['Cutroom','SceneFlow'].includes(n)).map(n=>'<button type="button" data-tool49="'+E(n)+'" data-where49="'+E(s)+'" title="Create '+E(n)+' in '+E(s?scopeName(s):'General')+'">'+icon43(n)+E(n)+'</button>').join('')+'</div><div class="modhead44"><input type="search" placeholder="Search modules" id="searchMod43"><select aria-label="Module type" id="type43">'+option('','All modules',filter43)+tools.map(n=>option(n,n,filter43)).join('')+'</select>'+btn(localStorage.layout43?'▦ Icons':'☷ List','qsLayout43','tab')+btn('+ Module','qsNew43','primary')+'</div><div id="mods43" class="'+(localStorage.layout43||'')+'">'+apps+files.map(t=>tile(t.title,t.tool42||qKinds[t.standalone],href43(t),t.id)).join('')+'</div><small id="empty44" hidden>No matching modules here.</small>'
}
function details43(t){
 const s='p/'+t.id
 if(!qOn(s,t.standalone))return
 modal(t.title,'<p>'+icon43(t.tool42||qKinds[t.standalone])+E(t.tool42||qKinds[t.standalone])+' · '+E(tget(t.moduleParent)?.title||t.moduleParent||'General')+' · '+E(qLevel(s,t.standalone))+'</p><div class="dsTools">'+launch42(t)+btn('Share','qsAccess43:'+s,'tab')+'</div>')
}
const url43=(s,k)=>location.origin+'/?'+new URLSearchParams({space43:s,dir43:k})
function chart45(s,raw=false){
 const p=s.startsWith('p/')?tget(s.slice(2)):null,dept=s.slice(2),boss=p?p.supervisor:leadFor(dept)
 const ds=p?[...new Set([...(p.divisions||[]),...projectTasks(p).flatMap(taskDepts)])]:[dept]
 const teams=p?p.projectTeams||[]:(db.subteams||[]).filter(t=>t.dept===dept)
 const parts=[...ds.map(d=>({name:d,lead:leadFor(d),members:teamMembers(d).filter(n=>!p||scopePeople(s).includes(n)||p.projectMembers?.includes(n))})),...teams]
 if(raw)return {name:p?.title||dept,boss,parts}
 return org60(s,{name:p?.title||dept,boss,parts})
}
function route43(){
 const s=qParams.get('space43');if(!s||qRoute||!scopes43().includes(s))return
 if(qParams.has('org45'))setTimeout(()=>modal('Org chart',chart45(s)),100)
 page='Projects';selectedProject=s[0]==='p'?s.slice(2):'';openDept=selectedProject?'':s.slice(2);indexMode=selectedProject?'Projects':'Departments';const k=qParams.get('dir43')||'';sessionStorage['focus/'+s.slice(2)]=folders43(s).some(a=>a[0]===k)?k:'';delete localStorage['dir42/'+actor+s+'/closed']
}
async function copy43(url){try{await navigator.clipboard.writeText(new URL(url,location.origin).href);note('Link copied')}catch{modal('Copy link','<input readonly value="'+E(new URL(url,location.origin).href)+'">')}}
function rights43(s,k){
 const grants=db.access43?.[s]||{},seen=new Set()
 while(k&&!seen.has(k)){seen.add(k);if(grants[k]?.[actor])return grants[k][actor]
 const f=db.folders?.find(f=>'f:'+f.id===k);k=f?.parent?'f:'+f.parent:f?.branch}
 return grants['']?.[actor]||{}
}
function share43(s,k='',link=''){
 const t=s.startsWith('p/')&&tget(s.slice(2)),url=link||(t?.standalone?href43(t):url43(s,k)),grants=db.access43?.[s]?.[k]||{},rights=rights43(s,k)
 const top='<div class="dsTools"><button type="button" class="tab" id="copy43">Copy link</button>'+E(qLead(s)?'Lead':rights.role||'Workspace default')+'</div><small>For existing studio profiles. Site sign-in and audience stay unchanged. Profiles are switchable, so these settings cannot protect confidential files.</small>'+Object.entries(grants).map(([n,g])=>'<p>'+E(n+' · '+g.role+(g.upload?' · Upload':'')+(g.modules?' · Modules':''))+'</p>').join('')
 const thread=(db.comments43?.[s]?.[k]||[]).map(c=>'<p>'+E(c.by+' · '+c.text)+'</p>').join('')
 const comment='<label>Comment<input name="comment"></label>'
 if(qLead(s)||['Editor','Commenter'].includes(rights.role)){
 const f=officeForm('Share · '+scopeName(s),top+thread+(qLead(s)?'<label>Studio profile<input list="profiles43" name="who" placeholder="Name or profile email"><datalist id="profiles43">'+db.people.map(n=>'<option value="'+E(n)+'">'+E(employeeData(n)?.email||'')+'</option>').join('')+'</datalist></label><label>Access<select name="role">'+opts(['Viewer','Commenter','Editor','Remove'],'Viewer')+'</select></label>'+(!t?.standalone?'<label><input type="checkbox" name="upload"> Allow uploads</label><label><input type="checkbox" name="modules"> Create modules</label>':''):'')+comment,async x=>{
 const n=x.who&&db.people.find(a=>[a,employeeData(a)?.email].some(b=>b&&b.toLowerCase()===x.who.trim().toLowerCase()))
 if(x.who&&!n)throw Error('Choose an existing studio profile')
 if(await save(()=>{
 if(n&&qLead(s)){const a=(((db.access43??={})[s]??={})[k]??={});if(x.role==='Remove')delete a[n];else a[n]={role:x.role,upload:!!x.upload,modules:!!x.modules}
 if(t?.standalone){const roles=((((db.suite??={})[s]??={}).roles??={})[n]??={});roles[t.standalone]=x.role==='Editor'?'Edit':x.role==='Remove'?'Off':'View'}}
 if(x.comment?.trim())(((db.comments43??={})[s]??={})[k]??=[]).push({by:actor,text:x.comment.trim()})
 }))close()
 })
 if(f.elements.who)f.elements.who.oninput=()=>{const g=grants[f.elements.who.value];f.elements.role.value=g?.role||'Viewer';if(f.elements.upload){f.elements.upload.checked=!!g?.upload;f.elements.modules.checked=!!g?.modules}}
 }else modal('Share',top+thread)
 $('#copy43').onclick=()=>copy43(url)
}
function drop43(s,dir,k,data){
 const old=k.startsWith('r:')&&db.resources42?.[s]?.find(a=>a.id===k.slice(2)),mod=k.startsWith('m:')&&tget(k.slice(2)),task=k.startsWith('task:')?k.slice(5):data.task
 if(mod&&(!mod.standalone||mod.moduleParent!==(s.startsWith('p/')?s.slice(2):s)))return
 const src=old||{name:mod?.title||tget(task)?.title||data.name||data.title||'Resource',module:mod?.id,task,asset:data.asset43,url:data.url}
 officeForm('Add '+src.name,'<label>Action<select name="kind">'+opts(['Proxy',...(old||mod?['Move']:[]),...(!mod&&!src.module?['Copy']:[])],'Proxy')+'</select></label><small>A proxy links to the original. Copy saves a separate directory entry.</small>',async x=>{
 if(await save(()=>{if(x.kind==='Move'){if(mod)mod.dir42=dir;else old.dir=dir}
 else {const v={...src,id:uid(),dir,type:x.kind,proxy:x.kind==='Proxy'?old?.id:undefined}
 if(x.kind==='Copy'&&(task||v.asset||v.task)){const a=tget(v.task)||db.itemIndex?.[s]?.find(i=>i.id===v.asset);v.note=[v.name,a?.category,a?.description,a?.status,a?.due].filter(Boolean).join(' · ');delete v.asset;delete v.task}
 ;((db.resources42??={})[s]??=[]).push(v)}}))close()
 })
}
function bind42(){
 const el=$('.drive42');if(!el)return
 const s=el.dataset.s42,id=s.slice(2),key=sessionStorage['focus/'+id]||'',pref='dir42/'+actor+s
 const dest=k=>k.startsWith('f:')?k.slice(2):'',project=s.startsWith('p/')?id:s
 const box=el.querySelector('.driveBody42'),meta=box.lastChild
 const historyKey='dirHistory54/'+actor+'/'+s[0],history=JSON.parse(sessionStorage[historyKey]||'[]')
 const here={s,key,tab:sessionStorage[pref+'tab']||'All'}
 const remember=()=>{history.push(here);sessionStorage[historyKey]=JSON.stringify(history.slice(-50))}
 const back=el.querySelector('[data-back54]')
 back.disabled=!history.length&&!key
 back.onclick=e=>{
  e.stopPropagation()
  const prev=history.pop()||{s,key:''}
  sessionStorage[historyKey]=JSON.stringify(history)
  const id=prev.s.slice(2)
  if(prev.s.startsWith('p/')&&!visibleProjects().some(t=>t.id===id))return render()
  if(prev.s.startsWith('p/'))selectedProject=id
  else openDept=id
  sessionStorage['focus/'+id]=prev.key
  sessionStorage['dir42/'+actor+prev.s+'tab']=prev.tab||'All'
  stable44(el,render)
 }
 el.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(b&&(b.dataset.go42!=null&&b.dataset.go42!==key||b.dataset.act?.startsWith('workspaceProject:')||b.dataset.tab43))remember()
 },true)
 directory44(el,box,remember)
 if(localStorage[pref+'/h'])box.style.height=localStorage[pref+'/h']
 box.onpointerup=()=>{if(box.offsetHeight&&box.style.height)localStorage[pref+'/h']=box.style.height}
 el.querySelector('input[type=search]').oninput=e=>box.querySelectorAll('article').forEach(a=>a.hidden=!a.dataset.name42.toLowerCase().includes(e.target.value.toLowerCase()))
 el.onclick=async e=>{
  const b=e.target.closest('button');if(!b)return
  const d=b.dataset
  if(d.image50)return asset50(s,d.image50)
  if(d.note43){const r=db.resources42[s].find(a=>a.id===d.note43);modal(r.name,'<p>'+E(r.note)+'</p>');return}
  if('go42' in d){sessionStorage['focus/'+id]=d.go42;return stable44(el,render)}
  if('list42' in d){localStorage[pref]=localStorage[pref]==='list'?'grid':'list';return stable44(el,render)}
  if('collapse42' in d){localStorage[pref+'/closed']=localStorage[pref+'/closed']?'':'yes';render()}
  if('asset42' in d){const r=await qApi(s,'writer',null,true);const i=r.data?.items.find(i=>i.id===d.asset42);if(i)pjInspect(s,i,r.data)}
  if(d.tab43){sessionStorage[pref+'tab']=d.tab43;return stable44(el,render)}
  if('share43' in d)return share43(s,key)
  if('library43' in d){
   meta.hidden=false;meta.innerHTML='<button style="float:right">×</button><strong>Library</strong><input type="search" placeholder="Find items"><div></div>'
   meta.firstChild.onclick=()=>meta.hidden=true
   const items=[...(qOn(s,'writer')?db.itemIndex?.[s]||[]:[]).map(i=>({name:i.name,asset43:i.id})),...qTasks(s).flatMap(t=>[{task:t.id,name:t.title},...(t.resources||[]).filter(a=>a.url).map(a=>({name:a.title||a.name||'File',url:a.url}))])]
   const q=meta.querySelector('input')
   q.oninput=()=>{const matches=items.filter(i=>String(i.name).toLowerCase().includes(q.value.toLowerCase()));meta.lastChild.innerHTML=matches.map(i=>'<button draggable="true" title="Drag into a folder or click to add here" class="navitem">'+E(i.name)+'</button>').join('')||'<small>No items</small>'
    ;[...meta.lastChild.children].forEach((v,i)=>{v.ondragstart=e=>e.dataTransfer.setData('text/plain',JSON.stringify(matches[i]));v.onclick=()=>{if(matches[i]&&(qLead(s)||rights43(s,key).role==='Editor'))drop43(s,key,'',matches[i])}})}
   q.oninput();return
  }
  const rights=rights43(s,key)
  if('module42' in d&&(qLead(s)||rights.modules))return new42(s,'Script')
  if(!qLead(s)&&rights.role!=='Editor')return
  if('rename42' in d&&qLead(s))officeForm('Rename file','<input name="label" required value="'+E(b.parentNode.dataset.name42)+'">',async x=>{if(await save(()=>{(((db.suite??={})[s]??={}).names42??={})[d.rename42]=x.label.trim()}))close()})
  if('new42' in d)officeForm('New folder','<input required name="label" placeholder="Folder name">',async x=>{if(await save(()=>{(db.folders??=[]).push({id:uid(),name:x.label,project,parent:dest(key),branch:dest(key)?'':key})}))close()})
 }
 for(const a of el.querySelectorAll('[data-go42],[data-target42]')){
 a.ondragenter=()=>a.classList.add('over43');a.ondragleave=()=>a.classList.remove('over43');a.ondrop=()=>a.classList.remove('over43')
 }
 for(const a of box.querySelectorAll('article')){
  const info=document.createElement('button');info.title='File details';info.textContent='ⓘ';info.onclick=()=>a.oncontextmenu({preventDefault(){}});a.insertBefore(info,a.lastChild)
  a.oncontextmenu=e=>{e.preventDefault();const k=a.dataset.id42,linked=a.dataset.module44,scope=linked?'p/'+linked:s
   const addr=a.dataset.target42||key,url=a.dataset.url44||a.querySelector('a')?.href||url43(s,addr)
   meta.hidden=false;meta.innerHTML='<button style="float:right" title="Close">×</button><b>'+E(a.dataset.name42)+'</b><p>'+E(a.lastChild.textContent+' · '+scopeName(s))+'</p><button class="tab">Copy link</button><button class="tab">Share</button>'
   const [x,copy,access]=meta.querySelectorAll('button')
   if(k&&qLead(s)&&a.dataset.target42==='f:'+k){
    const del=document.createElement('button');del.textContent='Delete folder';del.className='tab';del.style.color='#a54234'
    del.onclick=async()=>{
      const id='f:'+k,f=db.folders?.find(o=>o.project===project&&o.id===k)
      if(!f)return
      const parentKey=f.parent?'f:'+f.parent:f.branch||''
      if(!confirm('Delete “'+f.name+'”? Its files and subfolders will move up one level and inherit access there.'))return
      await save(()=>{
        for(const sub of db.folders)if(sub.project===project&&sub.parent===k){sub.parent=f.parent||'';sub.branch=f.branch||''}
        for(const file of db.resources42?.[s]||[])if(file.dir===id)file.dir=parentKey
        for(const mod of db.tasks)if(mod.moduleParent===project&&mod.dir42===id)mod.dir42=parentKey
        for(const file of f.files||[])((db.resources42??={})[s]??=[]).push({...file,id:uid(),name:file.name||file.title,dir:parentKey})
        if(db.access43?.[s])delete db.access43[s][id]
        db.folders=db.folders.filter(o=>o!==f)
      })
    };meta.append(del)
   }
   x.onclick=()=>meta.hidden=true;if(k?.startsWith('r:')&&qLead(s)){const del=document.createElement('button');del.textContent='Remove resource';del.onclick=async()=>{if(confirm('Remove this resource from the directory?'))await save(()=>{db.resources42[s]=db.resources42[s].filter(x=>x.id!==k.slice(2))})};meta.append(del)}
   copy.onclick=()=>copy43(url);access.onclick=()=>share43(scope,scope===s?addr:'',url)
  }
  a.ondragstart=e=>{if(a.dataset.id42){e.stopPropagation();e.dataTransfer.setData('text/x-file42',a.dataset.id42)}}
 }
  async function add(fs,dir){
  if(!qLead(s)&&!rights43(s,dir).upload&&rights43(s,dir).role!=='Editor')return note('Upload access required')
  try{const rows=[];for(const f of fs)rows.push({...await uploadMedia(f),id:uid(),dir,name:f.name,type:f.type})
  for(const row of rows)if(image50(row))Object.assign(row,{by50:actor,depts50:folderDept50(s,dir)})
  if(rows.length&&await save(()=>{((db.resources42??={})[s]??=[]).push(...rows)})){
   const img=rows.find(image50);if(img)asset50(s,img.id)
  }}catch(e){note(e.message)}
 }
 const input=el.querySelector('input[type=file]');if(input)input.onchange=()=>add(input.files,key)
 el.ondragover=e=>{e.preventDefault();e.stopPropagation();el.classList.add('drop50')}
 el.ondragleave=e=>{if(!e.relatedTarget||!el.contains(e.relatedTarget))el.classList.remove('drop50')}
 el.ondrop=e=>{
  el.classList.remove('drop50')
  e.preventDefault();e.stopPropagation()
  const dir=e.target.closest('[data-target42]')?.dataset.target42??e.target.closest('[data-go42]')?.dataset.go42??key
  const k=e.dataTransfer.getData('text/x-file42')
  if(e.dataTransfer.files.length)return add(e.dataTransfer.files,dir)
  if(!qLead(s)&&(rights43(s,dir).role!=='Editor'||rights43(s,key).role!=='Editor'))return
  let data={};try{data=JSON.parse(e.dataTransfer.getData('text/plain'))||{}}catch{}
  if(!k&&!data.url){const uri=e.dataTransfer.getData('text/uri-list').split('\n').find(a=>/^https?:/.test(a));if(uri)data={url:uri,name:resourceTitle('',uri)}}
  if(k.includes(':')||data.task||data.asset43||data.url)return drop43(s,dir,k,data)
   const folders=db.folders?.filter(v=>v.project===project)||[],f=folders.find(v=>v.id===k)
  if(!f)return
  for(let a=folders.find(v=>v.id===dest(dir));a;a=folders.find(v=>v.id===a.parent))if(a===f)return note('Select a destination outside this folder.')
  save(()=>{f.parent=dest(dir);f.branch=f.parent?'':dir})
 }
}
function sourceKey54(s,id){
 return 'panelSource54/'+actor+'/'+s+'/'+id+'/'+(sessionStorage['focus/'+s.slice(2)]||'')
}
function connect54(kind){
 return '<button type="button" class="tab" data-connect54="'+kind+'">Connect '+(kind==='Sheet'?'list':'SceneFlow')+'</button>'
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-connect54]');if(!b)return
 const panel=b.closest('.boardModule'),host=panel.dataset.space,kind=b.dataset.connect54
 const key=sourceKey54(host,panel.dataset.pjKey),table=kind==='Sheet'
 const sources=[...new Set([...panelSources47(host,kind),...visibleProjects().filter(t=>t.standalone===(table?'writer':'flow')&&qOn('p/'+t.id,t.standalone)).map(t=>'p/'+t.id)])]
 const form=officeForm(table?"Connect list":"Connect SceneFlow",'<label>Search<input type="search" placeholder="Find project or module"></label><label>Source<select name="origin54" required></select></label>'+(table?'<label>List<select name="list54"></select></label>':'')+'<button type="button" data-auto54>Follow directory</button>',async x=>{
  if(!sources.includes(x.origin54))throw Error('Choose an available source.')
  localStorage[key]=JSON.stringify({s:x.origin54,list:x.list54});close();render()
 },'Connect')
 const select=form.elements.origin54,find=form.querySelector('input')
 form.querySelector('[data-auto54]').onclick=()=>{delete localStorage[key];close();render()}
 select.onchange=async()=>{
  if(!table)return
  const id=select.value,group=form.elements.list54
  const show=items=>{group.innerHTML=opts([...new Set(['Overall','Shot list','Scene breakdown',...(tget(id.slice(2))?.divisions||[]),...items.map(i=>i.category).filter(Boolean)])],'Overall')}
  show(db.itemIndex?.[id]||[])
  if(id)try{const r=await qApi(id,'writer',null,true);if(id===select.value&&group.isConnected){const before=group.value;show([...(db.itemIndex?.[id]||[]),...(r.data?.items||[])]);group.value=before}}catch{}
 }
 find.oninput=()=>{select.innerHTML=sources.filter(id=>scopeName(id).toLowerCase().includes(find.value.trim().toLowerCase())).map(id=>option(id,scopeName(id))).join('');select.onchange()}
 find.oninput()
})
function listPanels(s){
 const extra=(db.deskCards?.[s]||[]).filter((c,i,all)=>c.type!=='Mood board'||all.findIndex(a=>a.type===c.type)===i)
 const hasImages=db.resources42?.[s]?.length&&fileList50(s).length
 const cards=(qOn(s,'writer')||hasImages)?[{id:'default',type:'Sheet',name:'Overall'},...extra.filter(c=>c.type!=='Sheet'||c.name!=='Overall'||c.userAdded||localStorage['list/'+actor+s+c.id]&&localStorage['list/'+actor+s+c.id]!=='Overall')]:extra
 return cards.map(c=>{
  let name=c.name,body=''
  const link=JSON.parse(localStorage[sourceKey54(s,c.id)]||'null'),source=link?.s||c.origin47||s,origin=E(source),id=E(c.id)
  const kind=c.type==='Sheet'?'Sheet':'SceneFlow'
  const ok=link&&qOn(source,kind==='Sheet'?'writer':'flow')&&visibleProjects().some(t=>'p/'+t.id===source)
  if(!ok&&!(!link&&c.id==='default'&&hasImages)&&['Sheet','Mood board','SceneFlow','Player','Storyboard'].includes(c.type)&&!panelSources47(s,['Sheet','Mood board'].includes(c.type)?c.type:'SceneFlow').includes(source))return pjPanel(s,c.id,name,'<small>Source unavailable for this profile.</small>'+(c.type==='Mood board'?'':connect54(kind)))
  if(c.type==='Sheet'){
   name=c.name==='Overall'?'List':c.name
   body='<div data-ds-lookup="'+origin+'" data-linked54="'+E(link?.list||'')+'" data-sheet="'+E(link?.list||c.group47||c.name)+'" data-host47="'+E(s)+'" data-grid47="'+(c.grid47?'yes':'no')+'" data-id="'+id+'"></div>'
  }else if(c.type==='Org chart'){name=c.name||'Org chart';body=chart45(s)}else if(c.type==='Mood board'){
   body='<div data-mood-preview="'+origin+'" data-id="'+id+'"></div>'
  }else if(['Player','SceneFlow','Storyboard','Gallery'].includes(c.type)){
   body='<div data-preview="'+origin+'" data-kind="'+c.type+'"></div>'
  }else if(c.type==='Tasks')body=viewEye('Projects')+treeRows(qTasks(s),'Projects')
  else if(c.type==='Calendar')body='<div class="scopeGlance" data-pj-cal="'+E(s)+'"></div>'
  else body=btn(E(c.name),'qsPanelCard:'+s+'|'+c.type,'tab')
  if(link&&['Sheet','SceneFlow','Player','Storyboard'].includes(c.type))body='<div class="connection54">'+connect54(kind)+'</div>'+body
  return pjPanel(s,c.id,name,body)
 }).join('')
}
function projectBindPanels(){
 bind42()
 for(const n of document.querySelectorAll('[data-progress62]'))episode62.observe(n)
 for(const node of document.querySelectorAll('[data-pj-cal]'))teamCalendar(node,qTasks(node.dataset.pjCal))
 const sources=new Map()
 document.querySelectorAll('[data-ds-lookup],[data-mood-preview]').forEach(async el=>{
  const s=el.dataset.dsLookup||el.dataset.moodPreview
  if(!qOn(s,'writer')){if(el.dataset.dsLookup)pjList(el,s,{});return}
  try{
   if(!sources.has(s))sources.set(s,qApi(s,'writer',null,true))
   const {data}=await sources.get(s)
   if(!el.isConnected)return
   if(el.dataset.moodPreview){

    moodPreview36(el,s,data||{})
   }else pjList(el,s,data||{})
  }catch{el.innerHTML='Cutroom preview unavailable '+(el.dataset.dsLookup?connect54('Sheet'):'')}
 })
}
const collator64=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
function sort64(rows,key,reverse=false){
 if(key)rows.sort((a,b)=>{
  const x=String(a[key]??'').trim(),y=String(b[key]??'').trim()
  if(!x||!y)return Number(!x)-Number(!y)
  return (reverse?-1:1)*collator64.compare(x,y)
 })
 return rows
}
function sizeSheet64(host,columns,pref){
 const table=host.querySelector('table')
 if(!table)return
 const widths=JSON.parse(localStorage[pref+'/widths64']||'{}')
 const defaults={Description:245,Item:164,Progress:95,Status:120,Due:108,'Shot code':106}
 const group=document.createElement('colgroup')
 table.prepend(group)
 const cols=columns.map(k=>group.appendChild(document.createElement('col')))
 const paint=()=>{
  let total=0
  columns.forEach((k,i)=>{
   const px=widths[k]||defaults[k]||130
   total+=px;cols[i].style.width=px+'px'
  })
  table.style.width=total+'px'
 }
 table.classList.add('grid64')
 paint()
 table.querySelectorAll('th').forEach((th,i)=>{
  const k=columns[i],handle=document.createElement('span')
  const set=w=>{widths[k]=Math.min(720,Math.max(46,w));paint()}
  const save=()=>localStorage[pref+'/widths64']=JSON.stringify(widths)
  handle.className='resize64';handle.tabIndex=0;handle.role='separator';handle.setAttribute('aria-orientation','vertical')
  handle.title='Resize '+k+' · Double-click to reset';handle.setAttribute('aria-label','Resize '+k)
  handle.onclick=e=>e.stopPropagation()
  handle.ondblclick=e=>{e.stopPropagation();delete widths[k];paint();save()}
  handle.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();set(th.offsetWidth+(e.key==='ArrowLeft'?-10:10));save()}}
  handle.onpointerdown=e=>{
   if(e.button!==0)return
   e.preventDefault();e.stopPropagation();th.draggable=false
   const start=e.clientX,initial=th.offsetWidth
   handle.setPointerCapture(e.pointerId)
   handle.onpointermove=t=>set(Math.round(initial+t.clientX-start))
   handle.onlostpointercapture=()=>{handle.onpointermove=null;th.draggable=true;save()}
  }
  th.append(handle)
 })
 for(const cell of table.querySelectorAll('td'))cell.title=cell.textContent
}
function scenes64(rows){
 const grouped=new Map()
 for(const r of sort64(rows.slice(),'Shot code')){
  if(!grouped.has(r.Scene))grouped.set(r.Scene,[])
  grouped.get(r.Scene).push(r)
 }
 return [...grouped].map(([scene,shots])=>{
  const progress=Math.round(shots.reduce((sum,r)=>sum+(parseFloat(r.Progress)||0),0)/shots.length)
  const counts=new Map()
  for(const row of shots){
   const name=parseFloat(row.Progress)===100?'Complete':row.Stage||row.Status||'To plan'
   counts.set(name,1+(counts.get(name)||0))
  }
  return {scene,shots,progress,stage:[...counts].map(([k,v])=>counts.size===1?k:v+' '+k).join(' · ')}
 })
}
function sceneMarkup64(scope,rows){
 return scenes64(rows).map(({scene,shots,progress,stage})=>'<details class="scene64"><summary><strong>Scene '+E(scene)+'</strong><span>'+shots.length+' shot'+(shots.length===1?'':'s')+' · '+E(stage)+'</span><progress max="100" value="'+progress+'"></progress><b>'+progress+'%</b></summary>'+shots.map(r=>'<a href="'+E(reelUrl36(scope,r.id))+'" target="_blank" rel="noopener" title="'+E(r.Description||'Open storyboard')+'"><strong>'+E(r['Shot code'])+'</strong><span>'+E([r.Stage,r.Status,r.Assigned].filter(Boolean).join(' · '))+'</span><b>'+E(r.Progress)+'</b></a>').join('')+'</details>').join('')
}
function pjList(el,s,data){
 const p=s.startsWith('p/')&&tget(s.slice(2)),all=[...(data.items||[]),...fileList50(s)]
 const names=[...new Set(['Overall','Shot list','Scene breakdown',el.dataset.sheet||'Overall',...(p?.divisions||[]),...all.flatMap(i=>i.depts50||[i.category]).filter(n=>n&&!['Scenes','Notes'].includes(n))])]
 const pref='list/'+actor+s+el.dataset.id,raw=p&&(!el.dataset.host47||el.dataset.host47===s)&&sessionStorage['focus/'+p.id]||''
 let focus=raw
 for(const seen=new Set();focus.startsWith('f:')&&!seen.has(focus);){seen.add(focus);const dir=db.folders?.find(v=>'f:'+v.id===focus);focus=dir?.parent?'f:'+dir.parent:dir?.branch||''}
 if(focus.startsWith('t:')){const d=db.subteams?.find(t=>t.id===focus.slice(2))?.dept;if(d)focus='d:'+d}
 if(focus.startsWith('d:')&&!names.includes(focus.slice(2)))names.push(focus.slice(2))
 if(el.dataset.linked54)focus=''
 const selected=el.dataset.linked54|| (focus.startsWith('d:')?focus.slice(2):focus.startsWith('i:')?'Overall':localStorage[pref]||el.dataset.sheet)
 let wide=(localStorage[pref+'/mode']||(el.dataset.grid47==='yes'?'Sheet':'List'))==='Sheet',sort=localStorage[pref+'/sort']||'',descend=localStorage[pref+'/desc']==='yes'
 const fields=['Item','Stage','Progress','Department','Assigned','Due','Description']
 const cols=[...new Set([...(localStorage[pref+'/cols']||'').split('|'),...fields])].filter(f=>fields.includes(f))
 const jobs=new Map(db.tasks.filter(t=>t.origin?.scope===s&&t.origin.kind==='writer').map(t=>[t.origin.id,t]))
 el.innerHTML='<div class="panelFilter"><select aria-label="Department">'+opts(names,names.includes(selected)?selected:'Overall')+'</select><button class="tab" title="List" aria-label="List">'+I('tasks')+'</button><button class="tab" title="Sheet" aria-label="Sheet"><svg class="ic" viewBox="0 0 24 24"><path d="M3 4h18v16H3zM3 10h18M3 15h18M10 4v16"/></svg></button><input type="search" placeholder="Find item" aria-label="Find item"></div><div class="pjSheet"></div>'
 const [select,list,sheet,input]=el.firstChild.children
 if(el.dataset.host47!==s)el.firstChild.insertAdjacentHTML('beforebegin','<small>'+E(scopeName(s))+'</small>')
 const table=el.lastChild
 let story62,shotSort=localStorage[pref+'/sort64']||'Shot code',reverse64=localStorage[pref+'/reverse64']==='yes'
 function show(){
  const name=select.value
  list.classList.toggle('sel',!wide);sheet.classList.toggle('sel',wide)
  if(name==='Shot list'){
    const keys=['Shot code','Description','Stage','Status','Assigned','Due','Progress']
    const visible=JSON.parse(localStorage[pref+'/shots']||'null')||keys
    const order=[...new Set([...(localStorage[pref+'/order64']||'').split('|'),...keys])].filter(k=>keys.includes(k))
    const chosen=wide?order.filter(k=>visible.includes(k)):['Shot code','Stage','Status','Progress']
    if(!story62)table.innerHTML='<small>Loading shots…</small>'
    ;(story62??=qApi(s,'story',null,true)).then(({data})=>{
     if(select.value!==name)return
     const rows=shotRows62(s,data).filter(row=>Object.values(row).join(' ').toLowerCase().includes(input.value.toLowerCase()))
     sort64(rows,shotSort,reverse64)
     table.innerHTML=(wide?'<details><summary>Columns</summary>'+keys.slice(1).map(k=>'<label><input type="checkbox" value="'+k+'" '+(chosen.includes(k)?'checked':'')+'>'+k+'</label>').join('')+'</details>':'')+'<table><thead><tr>'+chosen.map(k=>'<th draggable="'+wide+'" title="Sort by '+k+(wide?' · Drag to reorder':'')+'"><button type="button">'+k+(shotSort===k?reverse64?' ↓':' ↑':' ↕')+'</button></th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+chosen.map(k=>'<td>'+(k==='Shot code'?'<a target="_blank" rel="noopener" href="'+E(reelUrl36(s,row.id))+'">'+E(row[k])+'</a>':E(row[k]||'·'))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(!rows.length?'<small>No matching shots</small>':'')
     let from
     table.querySelectorAll('th').forEach((th,i)=>{
      const k=chosen[i]
      th.onclick=()=>{reverse64=shotSort===k&&!reverse64;shotSort=k;localStorage[pref+'/sort64']=k;localStorage[pref+'/reverse64']=reverse64?'yes':'no';show()}
      if(!wide)return
      th.ondragstart=e=>{from=k;e.stopPropagation();e.dataTransfer.setData('text/plain',k)}
      th.ondragover=e=>{if(from)e.preventDefault()}
      th.ondrop=e=>{if(!from)return;e.stopPropagation();e.preventDefault();const at=order.indexOf(k);order.splice(order.indexOf(from),1);order.splice(at,0,from);localStorage[pref+'/order64']=order.join('|');show()}
     })
     if(wide)sizeSheet64(table,chosen,pref+'/shots')
     const d=table.querySelector('details')
     if(d)d.onchange=()=>{localStorage[pref+'/shots']=JSON.stringify([keys[0],...[...d.querySelectorAll('input:checked')].map(i=>i.value)]);show();story62.then(()=>{const next=table.querySelector('details');if(next)next.open=true})}
    }).catch(()=>{story62=null;if(select.value===name)table.textContent='Could not load linked storyboard'})
    return
  }
  const columns=wide?cols:fields.slice(0,3)
  const rows=all.filter(i=>(!focus.startsWith('i:')||i.id===focus.slice(2))&&(name==='Overall'?!['Notes','Scenes'].includes(i.category)||focus.startsWith('i:'):(i.depts50?.includes(name)||i.category===(name==='Scene breakdown'?'Scenes':name)))&&i.name.toLowerCase().includes(input.value.toLowerCase())).map(i=>{
   const t=jobs.get(i.id)
   return {i,Item:i.name,Stage:i.stage,Progress:t?completion(t):null,Department:i.category,Assigned:i.owner,Due:i.due,Description:i.description}
  })
  if(columns.includes(sort))sort64(rows,sort,descend)
  const value=(r,k)=>r[k]==null||r[k]===''?'·':k==='Progress'?r[k]+'%':k==='Due'?fmt(r[k]):E(r[k])
  table.innerHTML='<table><thead><tr>'+columns.map(k=>'<th draggable="'+wide+'" title="Sort by '+k+(wide?' · Drag to reorder':'')+'"><button>'+k+(sort===k?descend?' ↓':' ↑':' ↕')+'</button></th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+columns.map(k=>'<td>'+(k==='Item'?'<button class="textbtn">'+E(r.Item)+'</button>':value(r,k))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(!rows.length?'<p>No matching items.</p>':'')+deskOpen(s,'writer',scopeName(s)+' · '+rows.length,{sheet:name})
  table.querySelectorAll('tbody tr').forEach((tr,j)=>{tr.onpointerenter=()=>peekItem47(tr,rows[j].i);tr.draggable=true;tr.ondragstart=e=>e.dataTransfer.setData('text/plain',JSON.stringify({asset43:rows[j].i.id,name:rows[j].i.name}));tr.onclick=()=>rows[j].i.file50?asset50(s,rows[j].i.file50):pjInspect(s,rows[j].i,data)})
  if(!rows.length){const hint=document.createElement('p');hint.className='pjPath';hint.innerHTML='<small>'+(input.value?'No matches':'No items in '+E(name))+'</small>'+deskOpen(s,'writer','Open '+scopeName(s));if(!input.value)hint.insertAdjacentHTML('afterbegin',connect54('Sheet'));table.append(hint)}
  if(wide)sizeSheet64(table,columns,pref+'/items')
  let source
  table.querySelectorAll('th').forEach((th,j)=>{
   th.onclick=()=>{descend=sort===columns[j]&&!descend;sort=columns[j];localStorage[pref+'/sort']=sort;localStorage[pref+'/desc']=descend?'yes':'no';show()}
   if(!wide)return
   th.ondragstart=e=>{source=j;e.dataTransfer.setData('text/plain',cols[j]);e.stopPropagation()}
   th.ondragover=e=>{if(source!=null)e.preventDefault()}
   th.ondrop=e=>{if(source==null)return;e.preventDefault();e.stopPropagation();cols.splice(j,0,cols.splice(source,1)[0]);localStorage[pref+'/cols']=cols.join('|');show()}
  })
 }
 list.onclick=sheet.onclick=e=>{wide=e.currentTarget===sheet;localStorage[pref+'/mode']=wide?'Sheet':'List';show()}
 input.oninput=show;select.onchange=()=>{if(el.dataset.host47){
 const k=sourceKey54(el.dataset.host47,el.dataset.id)
 localStorage[k]=JSON.stringify({s,list:select.value})
 }else localStorage[pref]=select.value;show()};show()
}
function peekItem47(row,item){
 let tip
 const timer=setTimeout(()=>{
  if(!row.isConnected)return stop()
  const image=item.pictures?.find(f=>/^\/media\/[a-f0-9-]{36}$/i.test(f.url))
  tip=document.createElement('div');tip.className='peek47'
  tip.innerHTML=(image?'<img src="'+E(image.url)+'">':'')+'<b>'+E(item.name)+'</b><small>'+E([item.category,item.stage,item.owner].filter(Boolean).join(' · '))+'</small>'+E((item.description||'').slice(0,170))
  document.body.append(tip)
  const r=row.getBoundingClientRect();tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-8,r.left+30))+'px';tip.style.top=Math.max(5,r.bottom+tip.offsetHeight+8<innerHeight?r.bottom+4:r.top-tip.offsetHeight-4)+'px'
 },150)
 function stop(){clearTimeout(timer);tip?.remove();document.removeEventListener('scroll',stop,true);row.removeEventListener('pointerleave',stop);row.removeEventListener('pointerdown',stop)}
 document.addEventListener('scroll',stop,true);row.addEventListener('pointerleave',stop);row.addEventListener('pointerdown',stop)
}
function pjInspect(s,i,data,trail=[]){
 if(!qOn(s,'writer'))return
 const key=deskKey(s,i)
 const jobs=db.tasks.filter(t=>t.relatedItems?.includes(key)||t.origin?.scope===s&&t.origin.kind==='writer'&&(t.origin.id===i.id||i.assetKey&&t.origin.assetKey===i.assetKey))
 const messages=()=>db.messages.filter(m=>deskAllowed(m)&&humanMessage(m)&&(m.itemKey===key||jobs.some(t=>taskIdsFor(m).includes(t.id))||m.mentions?.some(r=>r.scope===s&&r.id===i.id)))
 const channel=deskThread(i,s),postChannels=channel==='Item only'?[]:deskThreads(i,s)
 const talk=()=>chatHistory(messages(),false,false)
 const editable=qLevel(s,'writer')==='Edit'
 const pictures=(i.pictures||[]).filter(f=>/^\/media\/[a-f0-9-]{36}$/i.test(f.url))
 const anchors=r=>new Set([r.anchor,...(r.anchors||[])].filter(Boolean))
 const seen=anchors(i),scenes=data.items.filter(r=>r!==i&&r.category==='Scenes'&&seen.has(r.anchor))
 const tags=data.items.filter(r=>r!==i&&!['Scenes','Notes'].includes(r.category)&&[...anchors(r)].some(a=>seen.has(a)))
 const targets=[...scenes,...tags]
 const links=items=>items.map(t=>'<button class="textbtn" data-tag47="'+targets.indexOf(t)+'">'+E(t.name)+'</button>').join(' · ')
 const info=[['Department',E(i.category)],['Stage',E(i.stage)],['Assigned',pjPerson(i.owner)],['Start',i.start&&fmt(i.start)],['Due',i.due&&fmt(i.due)]]
 modal(i.name,'<div class="pjInspect taskSurface"><div class="pjPath">'+(trail.length?'<button class="tab" data-back47>‹ Back</button>':'')+qBadge('writer')+E(scopeName(s))+'</div>'+info.filter(([n,v])=>v).map(([n,v])=>'<div class="pjFact"><small>'+n+'</small><b>'+v+'</b></div>').join('')+'<p>'+E(i.description)+'</p>'+(pictures.length?'<h4>Concept art</h4>'+pictures.map(f=>'<img class="dsArt" src="'+E(f.url)+'" alt="'+E(f.name)+'">').join(''):'')+(scenes.length?'<details><summary>Appearances ('+scenes.length+')</summary>'+links(scenes)+'</details>':'')+(tags.length?'<details open><summary>'+(i.category==='Scenes'?'Tags':'Tags in shared scenes')+'</summary>'+[...new Set(tags.map(t=>t.category))].map(c=>'<p><small>'+E(c)+'</small> '+links(tags.filter(t=>t.category===c))+'</p>').join('')+'</details>':'')+'<div class="pjPath"><h4>Tasks</h4>'+viewEye('Projects')+'</div>'+(treeRows(jobs,'Projects')||'<small>No linked tasks yet.</small>')+'<h4>Discussion</h4><div id="pjDiscussion" class="messageLog">'+talk()+'</div>'+(editable?'<small>'+E(postChannels.map(n=>'#'+n).join(' · ')||'Item only')+'</small>'+composer('pjTalk','Message about '+i.name,true):'')+'</div>')
 for(const b of document.querySelectorAll('.pjInspect [data-tag47]'))b.onclick=()=>pjInspect(s,targets[+b.dataset.tag47],data,[...trail,i])
 if(trail.length)$('.pjInspect [data-back47]').onclick=()=>pjInspect(s,trail.at(-1),data,trail.slice(0,-1))
 const log=$('#pjDiscussion')
 scrollEnd(log)
 if(editable)bindComposer($('#pjTalk'),()=>({task:jobs[0]?.id||'',itemKey:key,channel,postChannels,reference:{kind:'writer',id:i.id,name:i.name,scope:s,assetKey:i.assetKey}}),true,()=>{log.innerHTML=talk();scrollEnd(log)})
}
document.addEventListener('click',e=>{
 const b=e.target.closest('.pjRemove,[data-restore-panel]')
 if(!b)return
 e.preventDefault()
 const d=b.closest('[data-pj-key]'),s=b.dataset.space||d.dataset.space,hidden=pjHidden(s)
 if(b.dataset.restorePanel){
  delete hidden[b.dataset.restorePanel]
  localStorage[pjHiddenKey(s)]=JSON.stringify(hidden)
  if(dialogBox.open)close();else render()
  pjReveal(b.dataset.restorePanel)
 }else{
  hidden[d.dataset.pjKey]=d.querySelector('summary span').textContent
  localStorage[pjHiddenKey(s)]=JSON.stringify(hidden)
  render();note('Panel hidden. Restore it from Add panel.')
 }
})

function find43(){
 if($('#find50'))return $('#find50').dismiss50()
 const allowed=new Set(visibleProjects()),entries=[],add=(type,name,open,scope='',img='',extra='')=>entries.push({type,name,open,scope,img,extra})
 for(const s of scopes43()){
 const go=k=>{close();sessionStorage['focus/'+s.slice(2)]=k;delete localStorage['dir42/'+actor+s+'/closed'];action((s.startsWith('p/')?'workspaceProject:':'deptSpace:')+s.slice(2))}
 add(s.startsWith('p/')?'Project':'Department',scopeName(s),()=>go(''))
 for(const [k,n] of folders43(s))if(k)add('Folder',n,()=>go(k),scopeName(s))
 for(const k of Object.keys(qKinds))if(qOn(s,k))add(qKinds[k],qConfig(s).names42?.[k]||scopeName(s),()=>window.open(qUrl(s,k),'_blank','noopener'),scopeName(s))
 for(const r of db.resources42?.[s]||[])add('Resource',r.name,()=>image50(r)?asset50(s,r.id):go(r.dir),scopeName(s),image50(r)?r.url:'',r.desc50||'')
 if(qOn(s,'writer'))for(const i of db.itemIndex?.[s]||[])add(i.category,i.name,async()=>{close();const r=await qApi(s,'writer',null,true),item=r.data?.items?.find(a=>a.id===i.id);if(item)pjInspect(s,item,r.data);else note('Item unavailable')},scopeName(s),i.pictures?.[0]?.url,i.description||'')
 }
 for(const t of db.tasks){
 if(t.standalone&&qOn('p/'+t.id,t.standalone))add(t.tool42||qKinds[t.standalone],t.title,()=>details43(t))
 else if(t.parent&&(worksOn(t)||canPlan(t)||allowed.has(root(t)))){add('Task',t.title,()=>{close();action('open:'+t.id)});for(const r of t.resources||[])add('Resource',r.title||r.name,()=>{close();action('open:'+t.id)})}}
 for(const n of db.people)add('Person',n,()=>{close();action('staffInfo:'+n)},'', '',initials(n))
 const anchor=$('#search43')
 if(!anchor)return
 const rect=anchor.getBoundingClientRect(),menu=document.createElement('section')
 menu.id='find50';menu.style.top=rect.bottom+5+'px';menu.style.right=Math.max(6,Math.min(innerWidth-410,innerWidth-rect.right))+'px'
 menu.innerHTML='<input id="query43" type="search" placeholder="Search Qboard" aria-label="Search Qboard"><div id="matches43"></div>'
 document.body.append(menu)
 const q=$('#query43'),box=$('#matches43')
 const icons=t=>/task/i.test(t)?I('tasks'):/person|cast|character/i.test(t)?I('team'):/project/i.test(t)?I('projects'):/location|set$/i.test(t)?'⌖':/puppet/i.test(t)?'♟':/folder/i.test(t)?'▰':/resource/i.test(t)?'▧':tools42[t]?icon43(t):'◇'
 const hide=()=>{menu.remove();document.removeEventListener('pointerdown',away,true)}
 function away(e){if(!menu.contains(e.target)&&!anchor.contains(e.target))hide()}
 document.addEventListener('pointerdown',away,true)
 let active=0
 q.oninput=()=>{
 const v=q.value.trim().toLowerCase()
 const list=entries.filter(a=>(a.name+' '+a.type+' '+a.scope+' '+a.extra).toLowerCase().includes(v)).sort((a,b)=>Number(String(b.name).toLowerCase().startsWith(v))-Number(String(a.name).toLowerCase().startsWith(v))).slice(0,80)
 active=0
 box.innerHTML=list.map(a=>'<button><i>'+(a.img?'<img width="24" height="24" style="border-radius:4px;object-fit:cover" src="'+E(safeResource(a.img))+'">':icons(a.type))+'</i><span>'+E(a.name||'Untitled')+'</span><small>'+E([a.type,a.scope].filter(Boolean).join(' · '))+'</small></button>').join('')||'<p>No matches</p>'
 box.querySelectorAll('button').forEach((b,i)=>b.onclick=async()=>{hide();try{await list[i].open()}catch(e){note(e.message)}})
 box.firstElementChild?.classList.add('focus50')
 }
 menu.onkeydown=e=>{
 e.stopPropagation()
 if(e.key==='Escape'){hide();anchor.focus();return}
 const buttons=box.querySelectorAll('button')
 if(e.key==='Enter'&&e.target===q){e.preventDefault();buttons[active]?.click()}
 if(buttons.length&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();buttons[active].classList.remove('focus50');active=(active+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length;buttons[active].classList.add('focus50');buttons[active].scrollIntoView({block:'nearest'})}
 }
 menu.dismiss50=hide;q.oninput();q.focus()
}
document.addEventListener('keydown',e=>{if(!qRoute&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();find43()}})
document.addEventListener('contextmenu',e=>{
 const b=e.target.closest('#mods43 article');if(!b)return;e.preventDefault()
 const id=b.dataset.file44
 if(id)modal(tget(id).title,'<div class="dsTools">'+launch42(tget(id))+btn('Share','qsAccess43:p/'+id,'tab')+(tget(id).owner===actor?btn('Link project','qsAssociate:'+id,'tab'):'')+'</div>')
 else share43(qSelected,'',b.firstChild.href)
})
function bind43(){
 const mods=$('#mods43')
 if(mods){
 const q=$('#searchMod43'),type=$('#type43')
 q.oninput=type.onchange=()=>{filter43=type.value||'';let count=0;for(const a of mods.children){a.hidden=!!((filter43&&a.dataset.type!==filter43)||!a.textContent.toLowerCase().includes(q.value.toLowerCase()));if(!a.hidden)count++}
 $('#empty44').hidden=count>0}
 q.oninput()
 }
  const el=$('.drive42')
 if(!el)return
 for(const b of document.querySelectorAll('#view a[href],#modal a[href]'))if(!b.closest('.drive42')&&b.href){b.ondragstart=e=>{e.stopPropagation();e.dataTransfer.setData('text/plain',JSON.stringify({name:b.textContent.trim()||'Resource',url:b.href}))}}
 for(const b of document.querySelectorAll('#view [data-act^="open:"],#modal [data-act^="open:"]')){if(b.closest('.drive42 article[data-id42]'))continue;b.draggable=true;b.ondragstart=e=>{e.stopPropagation();e.dataTransfer.setData('text/plain',JSON.stringify({task:b.dataset.act.slice(5)}))}}
}

function stable44(el,fn){
 const main=document.querySelector('main'),view=$('#view'),height=el.querySelector('.driveBody42')?.offsetHeight
 const y=el.getBoundingClientRect().top,scroll=main.scrollTop,win=window.scrollY
 const path=el.querySelector('.path44').scrollLeft
 view.style.minHeight=view.offsetHeight+'px'
 document.body.classList.add('moving49');try{fn()}finally{document.body.classList.remove('moving49')}
 const next=$('.drive42')
 if(!next){view.style.minHeight='';return}
 if(height)next.querySelector('.driveBody42').style.height=height+'px'
 next.querySelector('.path44').scrollLeft=path
 const restore=()=>{
  if(!next.isConnected)return
  main.scrollTop=scroll;window.scrollTo({top:win,behavior:'instant'})
  const delta=next.getBoundingClientRect().top-y
  if(delta&&main.scrollHeight>main.clientHeight)main.scrollTop+=delta
  else if(delta)window.scrollBy({top:delta,behavior:'instant'})
 }
 restore()
 requestAnimationFrame(()=>{if(next.isConnected){view.style.minHeight=(scroll+win+Math.min(innerHeight,main.clientHeight))+'px';restore()}})
}
function directory44(el,box,remember){
 for(const b of document.querySelectorAll('[data-visit46]'))b.onclick=()=>{remember();delete localStorage['dir42/'+actor+el.dataset.s42+'/closed'];sessionStorage['focus/'+el.dataset.s42.slice(2)]='d:'+b.dataset.visit46;stable44(el,render)}

 const enterProject=b=>{b.onclick=e=>{e.stopPropagation();const id=b.dataset.act.slice(17);stable44(el,()=>{selectedProject=id;openDept='';indexMode='Projects';projectPanel='Tasks';sessionStorage['focus/'+id]='';render()})}}
 for(const b of el.querySelectorAll('.path44 [data-act^="workspaceProject:"]'))enterProject(b)
 const folder='<svg width="44" height="36" viewBox="0 0 44 36" fill="none"><path fill="#62968e" d="M1 7a4 4 0 014-4h11l5 5h17a5 5 0 015 5v16a4 4 0 01-4 4H5a4 4 0 01-4-4z"/><rect x="1" y="11" width="42" height="22" rx="4" fill="#86b8ae"/></svg>'
 for(const a of box.querySelectorAll('article')){
 const b=a.firstElementChild,n=a.dataset.name42,team=a.dataset.target42==='teams',sub=b.dataset.act?.startsWith('workspaceProject:'),mod=b.dataset.act?.startsWith('qsInfo43:'),app=b.matches('a.dsJump')
 if(b.hasAttribute('data-go42')||sub){
 b.innerHTML=(team?folder.replace('#62968e','#496bc2').replace('#86b8ae','#83a0eb'):a.dataset.target42==='tasks'?folder.replace('#62968e','#be822b').replace('#86b8ae','#eaba5e'):folder)+'<span>'+E(n)+'</span>'
 b.className='tile44'
 if(sub)enterProject(b)
 }else if(mod||app){
 const url=mod?b.nextElementSibling.href:b.href,icon=b.firstElementChild?.outerHTML||I('link')
 if(mod){a.dataset.module44=b.dataset.act.slice(9);b.nextElementSibling.remove()}
 a.dataset.url44=url
 const target=document.createElement('button')
 target.className='tile44';target.innerHTML=icon+'<span>'+E(n)+'</span>';target.title=n+' · Double-click or press Enter to open'
 b.replaceWith(target)
 const open=()=>{const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';link.click()}
 const arrow=document.createElement('a');arrow.href=url;arrow.target='_blank';arrow.rel='noopener';arrow.textContent='↗';arrow.title='Open '+n;arrow.className='open47';a.insertBefore(arrow,a.lastChild)
 target.onclick=e=>{for(const other of box.querySelectorAll('[aria-selected=true]'))other.removeAttribute('aria-selected');a.setAttribute('aria-selected','true');if(e.detail===0||e.pointerType==='touch')open()}
 target.ondblclick=open
  }else{b.title=n;b.classList.add('tile44');const icon=b.querySelector('img,svg,.personCode')?.outerHTML||I(b.dataset.act?'tasks':b.dataset.asset42?'camera':'link');b.innerHTML=icon+'<span>'+E(n)+'</span>'}
 }
}
;(()=>{
 let timer,el
 function close(){clearTimeout(timer);el?.remove()}
 document.addEventListener('pointerover',e=>{
  const t=e.target.closest?.('#side [title],.drive42 [title],.path44 [title]')
  if(!t?.title||t.contains(e.relatedTarget))return
  close();t.addEventListener('pointerleave',close,{once:true})
  timer=setTimeout(()=>{
   if(!t.matches(':hover'))return
   el=document.createElement('div');el.textContent=t.title
   el.style.cssText='pointer-events:none;position:fixed;background:#233331;color:white;max-width:260px;padding:6px 9px;border-radius:6px;font:12px/1.4 system-ui;z-index:99999'
   document.body.append(el);const r=t.getBoundingClientRect()
   el.style.left=Math.max(5,Math.min(r.left,innerWidth-el.offsetWidth-8))+'px'
   el.style.top=(r.bottom+el.offsetHeight+10>innerHeight?r.top-el.offsetHeight-6:r.bottom+5)+'px'
  },160)
 })
 document.addEventListener('scroll',close,true);document.addEventListener('pointerdown',close)
})()
function image50(r){return !!r?.url&&(/^image\//i.test(r.type)||/\.(jpe?g|webp|png|gif|avif)$/i.test(r.name))}
function folderDept50(s,k){
 const seen=new Set()
 while(k?.startsWith('f:')&&!seen.has(k)){
  seen.add(k);const f=db.folders?.find(v=>'f:'+v.id===k);k=f?.parent?'f:'+f.parent:f?.branch||''
 }
 if(k.startsWith('t:'))k='d:'+(db.subteams?.find(t=>'t:'+t.id===k)?.dept||'')
 return [k.startsWith('d:')?k.slice(2):s.startsWith('d/')?s.slice(2):''].filter(Boolean)
}
function fileList50(s){
 return (db.resources42?.[s]||[]).filter(r=>image50(r)&&!r.off50&&!r.proxy).map(r=>{
 const ds=r.depts50??folderDept50(s,r.dir)
 return {file50:r.id,id:'image/'+r.id,name:r.name,pictures:[r],depts50:ds,category:ds[0]||'Images',description:r.desc50||''}
 })
}
async function asset50(s,id){
 const r=db.resources42?.[s]?.find(v=>v.id===id);if(!r)return
 const checked=r.depts50??folderDept50(s,r.dir),rights=rights43(s,r.dir),edit=qLead(s)||rights.role==='Editor'||rights.upload&&r.by50===actor
 const ds=[...new Set([...checked,...(tget(s.slice(2))?.divisions||[]),...departments()])]
 const targets=scopes43().filter(k=>k!==s&&k.startsWith('p/')&&qLead(k))
 const f=officeForm(r.name,'<section class="pjInspect"><img class="img50" src="'+E(safeResource(r.url))+'"><small>'+E(scopeName(s))+'</small><fieldset '+(!edit?'disabled':'')+'><label>Name<input required name="filename" value="'+E(r.name)+'"></label><label>Description<textarea name="desc">'+E(r.desc50||'')+'</textarea></label><label><input type="checkbox" name="listed" '+(!r.off50?'checked':'')+'> Show in lists</label><details open><summary>Departments</summary>'+ds.map((d,j)=>'<label><input type="checkbox" name="dept'+j+'" '+(checked.includes(d)?'checked':'')+'> '+E(d)+'</label>').join('')+'</details><label>Also link to project<select name="project"><option value="">Choose project</option>'+targets.map(k=>option(k,scopeName(k))).join('')+'</select></label><div id="attach50"></div></fieldset></section>',async x=>{
 if(!edit)return close()
 if(!x.filename.trim())throw Error('Enter a filename')
 if(await save(()=>{
 Object.assign(r,{name:x.filename.trim(),desc50:x.desc,depts50:ds.filter((d,j)=>x['dept'+j]),off50:!x.listed})
 if(x.target)r.tags50=[...new Set([...(r.tags50||[]),x.target])]
 if(targets.includes(x.project)){
 const rows=((db.resources42??={})[x.project]??=[])
 if(!rows.some(v=>v.url===r.url))rows.push({...r,id:uid(),dir:'',tags50:[]})
 }
 })){close();note(x.target?'Artwork queued for the next Cutroom sync':'Image saved')}
 },edit?'Save':'Close')
 if(edit&&qOn(s,'writer')&&qLevel(s,'writer')==='Edit')try{
 const items=(await qApi(s,'writer',null,true)).data?.items||[]
 f.querySelector('#attach50').innerHTML='<label>Attach artwork in Cutroom<select name="target"><option value="">Select item or scene</option>'+items.filter(i=>i.assetKey).map(i=>option(i.assetKey,i.category+' · '+i.name)).join('')+'</select></label>'
 }catch{note('Could not load artwork destinations')}
}

function org60(s,{name,boss,parts}){
 const nodes=[],edges=[],v=db.org60?.[s]||{},write=qLead(s)
 function add(id,name,x,y,parent='',color='#e3f0ec'){
  nodes.push({id,name:v.names?.[id]||name,x,y,color,...v.positions?.[id]})
  if(parent)edges.push([parent,id])
 }
 add('root',[name,boss].filter(Boolean).join(' · '),Math.max(15,(parts.length-1)*88+15),15)
 parts.forEach((t,i)=>{
  const id='team:'+JSON.stringify([t.dept,t.name||t.title,t.id]),x=15+i*176
  const parent=parts.find(a=>a!==t&&!a.dept&&a.name===t.dept)
  add(id,t.name||t.title||'Team',x,98,parent?'team:'+JSON.stringify([parent.dept,parent.name,parent.id]):'root','hsl('+((161+i*47)%360)+' 50% 88%)')
  ;[...new Set([t.lead,...(t.members||[])].filter(Boolean))].forEach((n,j)=>add(id+'/'+n,n,x,183+j*75,id,'white'))
 })
 for(const n of v.custom||[])add(n.id,n.name,n.x,n.y)
 const all=[...new Map([...edges,...v.edges||[]].map(pair=>[JSON.stringify(pair),pair])).values()].filter(e=>!v.removed?.includes(JSON.stringify(e)))
 const actions=write?'<button type="button" data-add60 title="Add a card below the selected card">＋ Add card</button><button type="button" data-link60 aria-pressed="false" title="Choose two cards to connect or disconnect">Connect</button><button type="button" data-group62 aria-pressed="false" title="Select cards together">Group</button>':''
 return '<div class="org60" data-chart="'+E(s)+'"><div class="bar63">'+actions+'<div class="zoom63"><button type="button" data-z="-1" aria-label="Zoom out">−</button><button type="button" data-z="0" title="Reset zoom">100%</button><button type="button" data-z="1" aria-label="Zoom in">+</button><button type="button" data-fit63 title="Fit all cards">Fit</button></div></div><div class="view60"><div class="world60" data-edges="'+E(JSON.stringify(all))+'" data-write="'+Number(write)+'" style="width:'+Math.max(900,...nodes.map(n=>n.x+200))+'px;height:'+Math.max(550,...nodes.map(n=>n.y+120))+'px"><svg></svg>'+nodes.map(n=>'<button type="button" data-node="'+E(n.id)+'" style="left:'+n.x+'px;top:'+n.y+'px;background:'+n.color+'">'+E(n.name)+'</button>').join('')+'</div></div></div>'
}
function spot63(x,y,boxes){
 x=Math.max(12,Math.round(x));y=Math.max(12,Math.round(y))
 for(let i=0;;i++){
 const left=x+(i%3)*176,top=y+Math.floor(i/3)*72
 if(!boxes.some(b=>left<b.x+164&&left+164>b.x&&top<b.y+b.h+10&&top+60>b.y))return {x:left,y:top}
 }
}
function chartZoom63(host,value,fit=false){
 const w=host.querySelector('.world60'),view=w.parentElement,old=+w.style.zoom||1
 const cards=[...w.querySelectorAll('[data-node]')]
 const right=Math.max(...cards.map(b=>b.offsetLeft+b.offsetWidth))+16
 const bottom=Math.max(...cards.map(b=>b.offsetTop+b.offsetHeight))+16
 const x=(view.scrollLeft+view.clientWidth/2)/old,y=(view.scrollTop+view.clientHeight/2)/old
 const z=fit?Math.min(1,view.clientWidth/right,view.clientHeight/bottom):Math.min(2,Math.max(.1,value))
 if(!z)return
 w.style.width=Math.max(right,view.clientWidth/z)+'px'
 w.style.height=Math.max(bottom,view.clientHeight/z)+'px'
 w.style.zoom=z
 host.querySelector('[data-z="0"]').textContent=Math.round(z*100)+'%'
 view.scrollLeft=fit?0:x*z-view.clientWidth/2
 view.scrollTop=fit?0:y*z-view.clientHeight/2
}
function mode63(host,mode=''){
 const w=host.querySelector('.world60')
 w.dataset.connect=mode==='link'?'start':''
 w.dataset.group=mode==='group'?'1':''
 for(const n of w.querySelectorAll('.picked62'))n.classList.remove('picked62')
 const link=host.querySelector('[data-link60]'),group=host.querySelector('[data-group62]')
 if(!link)return
 link.setAttribute('aria-pressed',mode==='link');group.setAttribute('aria-pressed',mode==='group')
 link.textContent=mode==='link'?'Pick first':'Connect'
 group.textContent=mode==='group'?'Cancel':'Group'
}
function edit63(host,b=null,point=null){
 const s=host.dataset.chart,w=host.querySelector('.world60'),view=w.parentElement
 if(!qLead(s))return
 if(host.querySelector('.name63')){host.querySelector('.name63 input').focus();return}
 const parentCard=b||point?null:w.querySelector('.picked62')
 mode63(host)
 const z=+w.style.zoom||1
 const pos=b?{x:b.offsetLeft,y:b.offsetTop}:spot63(point?.x??parentCard?.offsetLeft??(view.scrollLeft+24)/z,
  point?.y??(parentCard?parentCard.offsetTop+parentCard.offsetHeight+32:(view.scrollTop+24)/z),
  [...w.querySelectorAll('[data-node]')].map(n=>({x:n.offsetLeft,y:n.offsetTop,h:n.offsetHeight})))
 const editor=document.createElement('div')
 editor.className='name63'
 editor.innerHTML='<input aria-label="Card name" placeholder="Name or note" maxlength="180"><button type="button" title="Save card" aria-label="Save card">✓</button><button type="button" aria-label="Cancel" title="Cancel">×</button>'
 const [input,ok,cancel]=editor.children
 input.value=b?.textContent||''
 const original=[view.scrollLeft,view.scrollTop]
 const size=Math.min(1.1,Math.max(.8,z))
 editor.style.cssText='zoom:'+size+';left:'+pos.x*z/size+'px;top:'+pos.y*z/size+'px'
 if(parentCard)parentCard.classList.add('picked62')
 w.append(editor)
 editor.scrollIntoView({block:'nearest',inline:'nearest'});input.focus();input.select()
 const dismiss=()=>{editor.remove();view.scrollLeft=original[0];view.scrollTop=original[1]}
 cancel.onclick=dismiss
 input.onkeydown=e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Enter'){e.preventDefault();ok.click()}else if(e.key==='Escape')dismiss()}
 ok.onclick=async()=>{
 const name=input.value.trim()
 if(!name){input.focus();return}
 if(b&&b.textContent===name){dismiss();return}
 const id=b?.dataset.node||uid()
 ok.disabled=cancel.disabled=input.disabled=true
 const saved=await save(()=>{
 const v=(db.org60??={})[s]??={}
 if(b)(v.names??={})[id]=name
 else{
 (v.custom??=[]).push({id,name,...pos})
 if(parentCard)(v.edges??=[]).push([parentCard.dataset.node,id])
 }
 },()=>{})
 if(!saved){ok.disabled=cancel.disabled=input.disabled=false;input.focus();return}
 editor.remove()
 const n=b||document.createElement('button')
 if(!b){
 n.type='button';n.dataset.node=id;n.style.cssText='left:'+pos.x+'px;top:'+pos.y+'px;background:#f1f5ff'
 w.append(n)
 if(parentCard)w.dataset.edges=JSON.stringify([...JSON.parse(w.dataset.edges),[parentCard.dataset.node,id]])
 }
 n.textContent=name
 if(!parentCard)n.classList.add('picked62')
 chartZoom63(host,z);lines60(w);n.scrollIntoView({block:'nearest',inline:'nearest'})
 }
}
function lines60(w){
 const nodes=new Map([...w.querySelectorAll('[data-node]')].map(b=>[b.dataset.node,b]))
 w.querySelector('svg').innerHTML=JSON.parse(w.dataset.edges).map(([i,j])=>{
 const a=nodes.get(i),b=nodes.get(j);if(!a||!b)return ''
 const x=a.offsetLeft+a.offsetWidth/2,y=a.offsetTop+a.offsetHeight,u=b.offsetLeft+b.offsetWidth/2,v=b.offsetTop,m=(y+v)/2
 return '<path d="M'+x+' '+y+' C'+x+' '+m+' '+u+' '+m+' '+u+' '+v+'"/>'
 }).join('')
}
const chartObserver60=new ResizeObserver(entries=>entries.forEach(({target})=>lines60(target)))
new MutationObserver(records=>{
 for(const record of records)for(const node of record.addedNodes){
 if(!(node instanceof HTMLElement))continue
 if(node.matches('.world60'))chartObserver60.observe(node)
 else if(node.childElementCount)node.querySelectorAll('.world60').forEach(w=>chartObserver60.observe(w))
 }
}).observe(document.body,{childList:true,subtree:true})
document.addEventListener('click',e=>{
 const host=e.target.closest('.org60');if(!host||e.target.closest('.name63'))return
 const w=host.querySelector('.world60'),s=host.dataset.chart,b=e.target.closest('button')
 if(host.querySelector('.name63')){host.querySelector('.name63 input').focus();return}
 if(!b){mode63(host);return}
 if(b.hasAttribute('data-fit63')){chartZoom63(host,1,true);return}
 if(b.dataset.z){chartZoom63(host,+b.dataset.z?(+w.style.zoom||1)+.15*Number(b.dataset.z):1);return}
 if(!qLead(s))return
 function commit(fn){return save(()=>fn((db.org60??={})[s]??={}),()=>{})}
 if(b.hasAttribute('data-add60')){edit63(host);return}
 if(b.hasAttribute('data-group62')){
 if(!w.dataset.group){mode63(host,'group');return}
 const ids=[...w.querySelectorAll('.picked62')].map(n=>n.dataset.node)
 if(ids.length)commit(v=>{v.groups=(v.groups||[]).filter(g=>!g.some(i=>ids.includes(i)));if(ids.length>1)v.groups.push(ids)})
 mode63(host);return
 }
 if(b.hasAttribute('data-link60')){mode63(host,w.dataset.connect?'':'link');return}
 const id=b.dataset.node;if(!id)return
 if(w.dataset.group){
 b.classList.toggle('picked62')
 const count=w.querySelectorAll('.picked62').length
 host.querySelector('[data-group62]').textContent=count>1?'Group '+count:count?'Ungroup':'Cancel'
 return
 }
 if(w.dataset.connect){
 const a=w.dataset.connect
 if(a==='start'){w.dataset.connect=id;b.classList.add('picked62');host.querySelector('[data-link60]').textContent='Pick second';return}
 mode63(host)
 if(a===id)return
 const edges=JSON.parse(w.dataset.edges),same=e=>e.includes(a)&&e.includes(id),existing=edges.find(same)
 w.dataset.edges=JSON.stringify(existing?edges.filter(e=>!same(e)):[...edges,[a,id]])
 lines60(w);commit(v=>{if(existing)(v.removed??=[]).push(JSON.stringify(existing));else{v.removed=(v.removed||[]).filter(k=>!same(JSON.parse(k)));(v.edges??=[]).push([a,id])}});return
 }
 mode63(host);b.classList.add('picked62')
},true)
document.addEventListener('pointerdown',e=>{
 const b=e.target.closest('.org60 [data-node]');if(!b||e.button!==0)return
 const host=b.closest('.org60'),w=host.querySelector('.world60'),s=host.dataset.chart,z=+w.style.zoom||1,id=b.dataset.node
 if(w.dataset.group||w.dataset.connect||!qLead(s)||host.querySelector('.name63'))return
 e.stopPropagation()
 function commit(fn){return save(()=>fn((db.org60??={})[s]??={}),()=>{})}
 const ids=new Set([id]),links=JSON.parse(w.dataset.edges)
 if(!e.altKey)for(const a of ids){
 for(const [from,to] of links)if(from===a)ids.add(to)
 for(const g of db.org60?.[s]?.groups||[])if(g.includes(a))for(const n of g)ids.add(n)
 }
 const targets=[...w.querySelectorAll('[data-node]')].filter(n=>ids.has(n.dataset.node)).map(n=>({n,x:n.offsetLeft,y:n.offsetTop}))
 const px=e.clientX,py=e.clientY,minX=Math.min(...targets.map(t=>t.x)),minY=Math.min(...targets.map(t=>t.y))
 b.setPointerCapture(e.pointerId)
 b.onpointermove=t=>{const dx=Math.max(-minX,(t.clientX-px)/z),dy=Math.max(-minY,(t.clientY-py)/z)
 for(const {n,x,y} of targets){n.style.left=x+dx+'px';n.style.top=y+dy+'px'}lines60(w)}
 b.onlostpointercapture=()=>{b.onpointermove=null;if(targets.some(({n,x,y})=>x!==n.offsetLeft||y!==n.offsetTop))commit(v=>{for(const {n} of targets)(v.positions??={})[n.dataset.node]={x:n.offsetLeft,y:n.offsetTop}})}
},true)
document.addEventListener('dblclick',e=>{
 const host=e.target.closest('.org60')
 if(!host||!e.target.closest('.view60')||e.target.closest('.name63'))return
 const w=host.querySelector('.world60'),b=e.target.closest('[data-node]')
 if(w.dataset.group||w.dataset.connect)return
 const r=w.getBoundingClientRect(),z=+w.style.zoom||1
 edit63(host,b,b?null:{x:(e.clientX-r.left)/z-76,y:(e.clientY-r.top)/z-20})
})
function shotRows62(s,data){
 const labels=new Map(stages().map(a=>[a.key,a.name]))
 const jobs=new Map(db.tasks.filter(t=>t.origin?.scope===s&&t.origin.kind==='flow').map(t=>[t.origin.id,t]))
 return (data?.shots||[]).map(v=>{
 const t=jobs.get(v.id),p=v.plan62||{}
 return {id:v.id,Scene:String(v.scene??''),'Shot code':v.scene+'-'+v.shotCode,Description:v.description||v.action,Stage:labels.get(t?.stage||p.stage||v.stage)||t?.stage||p.stage||v.stage,Status:t?statusName(t):'To plan',Assigned:t?.owner||p.owner,Due:t?.due||p.due,Progress:(t?completion(t):0)+'%'}
 })
}
const episode62=new IntersectionObserver(entries=>entries.forEach(async({target:n,isIntersecting})=>{
 if(!isIntersecting)return
 episode62.unobserve(n)
 const s=n.dataset.progress62
 try{const rows=shotRows62(s,(await qApi(s,'story',null,true)).data)
 if(!n.isConnected)return
 if(!rows.length){n.textContent='No shots planned yet';return}
 const total=Math.round(rows.reduce((a,r)=>a+parseFloat(r.Progress),0)/rows.length)
 const label=rows.length+(rows.length===1?' shot':' shots')+' · '+total+'% complete'
 n.innerHTML=n.hasAttribute('data-episode64')?'<small>'+label+'</small>'+sceneMarkup64(s,rows):'<details><summary>Shot list · '+label+'</summary></details>'
 const expand=n.querySelector(':scope > details:not(.scene64)')
 if(expand)expand.ontoggle=()=>{if(expand.open&&!expand.querySelector('.scene64'))expand.insertAdjacentHTML('beforeend',sceneMarkup64(s,rows))}
 }catch{n.textContent='Shot list unavailable for this profile or project.'}
}))
