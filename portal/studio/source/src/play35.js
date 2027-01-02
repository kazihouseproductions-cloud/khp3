const previewMedia35=url=>/^\/media\/[a-f0-9-]{36}$/i.test(url)
function cutRef(data,scope,at){
 const cut=deskCut(data),c=cut.at(at)
 if(!c)return null
 return {...c,scope,kind:'flow',at,flowName:cut.name,sourceTime:(c.offset||0)+(at-c.start)*(c.speed||1),name:c.name||'Timeline'}
}
function cutLabel(o){
 const project=o.scope.startsWith('p/')?tget(o.scope.slice(2)):null
 const title=project?.moduleParent?tget(project.moduleParent)?.title:project?.title||o.scope.slice(2)
 return [...new Set([title,project?.standalone&&project.title,'SceneFlow',o.flowName,o.shot||o.name?.split(' · ')[0]].filter(Boolean))].join(' · ')
}
const cutRequests=new Map()
async function loadCut(scope){
 if(qRoute==='flow'&&qScope===scope&&window.qStudio?.data)return window.qStudio.data
 if(!cutRequests.has(scope))cutRequests.set(scope,qApi(scope,'flow',null,true).then(r=>r.data).finally(()=>cutRequests.delete(scope)))
 return cutRequests.get(scope)
}
async function mountCut(box){
 if(box.dataset.bound)return
 box.dataset.bound='1'
 const o=JSON.parse(box.dataset.cut)
 let data
 try{data=await loadCut(o.scope)}catch{}
 playCut(box,data,previewMedia35)
}
if(typeof MutationObserver!=='undefined'){
 const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);mountCut(e.target)}})
 new MutationObserver(records=>{for(const r of records)for(const node of r.addedNodes){
  if(node.matches?.('[data-cut]'))observer.observe(node)
  node.querySelectorAll?.('[data-cut]').forEach(el=>observer.observe(el))
 }}).observe(document.documentElement,{childList:true,subtree:true})
}
function dockResize(box){
 let grip=document.getElementById('dockGrip')
 if(!grip){
  grip=document.createElement('div');grip.id='dockGrip';grip.tabIndex=0;grip.role='separator';grip.ariaLabel='Resize panel';grip.setAttribute('aria-orientation','vertical')
  box.before(grip)
 }
 const left=localStorage.deskSide==='left',key='dockWidth/'+qRoute+'/'+(left?'left':'right')
 grip.hidden=box.hidden;grip.style.order=left?'-1':'1'
 if(left)box.after(grip);else box.before(grip)
 function resize(w,save){
  w=Math.round(Math.min(Math.max(270,w),innerWidth*.75))
  box.style.flexBasis='min('+w+'px,75vw)';grip.setAttribute('aria-valuenow',w)
  if(save)localStorage[key]=w
 }
 resize(+localStorage[key]||Math.min(360,innerWidth*.38))
 grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(box.offsetWidth+((e.key==='ArrowLeft')===left?-16:16),true)}}
 grip.onpointerdown=e=>{
  e.preventDefault();grip.setPointerCapture(e.pointerId)
  const x=e.clientX,w=box.offsetWidth
  grip.onpointermove=e=>resize(w+(left?1:-1)*(e.clientX-x),true)
  grip.onlostpointercapture=()=>grip.onpointermove=null
 }
}
