let feedHome=false,feedPanel='',activityFilter='All';
const detailed=()=>localStorage.getItem('cue.alerts2.'+actor)==='on';
const humanMessage=m=>!!(['Update','Comment','Feedback','Progress','Message'].includes(m.kind)||!m.kind);
const gallerySymbol=()=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="3" width="16" height="15" rx="3"/><path d="m6 15 4-4 3 3 3-5 4 6M2 7v11a3 3 0 0 0 3 3h12"/><circle cx="10" cy="8" r="1"/></svg>';
function deptInk(d){const rgb=depColor(d).slice(1).match(/../g).map(c=>parseInt(c,16));return 'rgb('+rgb.map(c=>Math.round(c*.72)).join(',')+')'}
function weekDots(d){
 const items=dayItems(d),map=new Map();
 for(const t of items){const name=colorBy==='Project'?proj(t):colorBy==='Schedule'?timing(t)[0]:taskDepts(t).find(n=>!hiddenDepts[scope==='Mine'?'mine':'calendar'].has(n))||'No department';map.set(name,calendarColor(t))}
 return '<small class="weekDots" aria-label="'+E([...map.keys()].join(', '))+'">'+[...map].slice(0,5).map(([name,c])=>'<i title="'+E(name)+'" style="background:'+c+'"></i>').join('')+'</small>';
}
const channelNames=()=>[...new Set(['Studio',...db.messages.filter(m=>!m.direct&&m.channel&&m.channel!=='Item only').map(m=>m.channel),...departments(),...Object.keys(db.channelSettings||{}),...visibleProjects().filter(p=>!p.archived).map(boardChannelName),...db.messages.filter(m=>!m.direct&&!m.board).map(channelOf)])].filter(n=>!db.channelSettings?.[n]?.hidden);
function channelHome(){return '<section class="feedStream channelHome"><h1>Home</h1><div class="homeList">'+recentTalks()+'<details open><summary>Channels</summary>'+channelNames().map(c=>{const unseen=db.messages.some(m=>!m.direct&&messageInChannel(m,c)&&m.by!==actor&&!seen(m));return '<button class="homeChannel '+(unseen?'hasUnread':'')+'" data-act="channel:'+E(c)+'"><span>#</span>'+E(channelLabel(c))+(unseen?'<i aria-label="Unread" class="readDot"></i>':'')+'</button>'}).join('')+'</details></div>'+feedDock()+'</section>'}
function feedDock(){const active=page==='My tasks'?'My tasks':feedPanel==='Activity'?'Activity':feedPanel.startsWith('DM')?'DMs':'Home';return '<nav aria-label="Workspace navigation" class="feedDock">'+[['My tasks','nav:My tasks','tasks'],['Home','channelHome','projects'],['DMs','directPeople','chat'],['Activity','comments','bell']].map(([n,a,i])=>btn(n,a,'dockItem '+(active===n?'selectedDock':''),i)).join('')+'</nav>'}
function switchPanel(name){if(dialogBox.open)close();page='Team feed';feedHome=name==='Home';feedPanel=feedHome?'':name;render()}
function feedPanelView(){const isChat=feedPanel==='DM chat';let title=isChat?directPeer:feedPanel==='DMs'?'Direct messages':'Activity';
 const body=isChat?'<div id="directLog" class="messageLog">'+directHistory(directPeer)+'</div>'+composer('directForm','Message '+directPeer,true):feedPanel==='DMs'?'<div class="panelList">'+db.people.filter(p=>p!==actor).map(p=>btn(E(p)+(directItems(p).some(m=>m.by!==actor&&!seen(m))?' <i class="readDot"></i>':''),'dm:'+p,'notice')).join('')+'</div>':activityContent(activityFilter);
 return '<section class="feedStream feedPanel"><div class="panelTitle">'+(isChat?btn('Back','directPeople','tab','left'):'')+'<h2>'+E(title)+'</h2></div>'+body+feedDock()+'</section>'
}
function modeMenu(){const anchor=$('[data-act=viewMode]'),p=pop(anchor,'Conversation view',['Messages','Detailed'].map(s=>'<button class="modeRow" data-mode="'+s+'"><b>'+s+'</b><small>'+(s==='Messages'?'Conversations, feedback and media':'Conversations plus task and schedule updates')+'</small></button>').join(''));p.onclick=e=>{const b=e.target.closest('[data-mode]');if(b){localStorage.setItem('cue.feedMode.'+actor,b.dataset.mode);feedType='Updates';p.remove();render()}}}
function readVisibleChannel(){const log=$('#chatLog');if(!log||dialogBox.open||document.hidden)return;const r=log.getBoundingClientRect(),ids=new Set();log.querySelectorAll('[data-message]').forEach(n=>{const v=n.getBoundingClientRect();if(v.bottom>r.top&&v.top<r.bottom)ids.add(n.dataset.message)});const fresh=db.messages.filter(m=>ids.has(m.id)&&m.by!==actor&&!seen(m));if(fresh.length)markRead(fresh);log.onscroll=()=>requestAnimationFrame(readVisibleChannel)}
function stamp(time){const date=new Date(time),day=iso(date),clock=date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});return day===today()?clock:(day===add(today(),-1)?'Yesterday':fmt(day,{month:'short',day:'numeric'}))+' · '+clock}
function replySummary(id){const replies=threadItems(id).filter(m=>m.reply),last=replies.at(-1);if(!last)return '';return btn('<b>'+replies.length+' '+(replies.length===1?'reply':'replies')+'</b><time>'+E(stamp(last.time))+'</time>','reply:'+id,'replySummary')}
function activityView(tab){activityFilter=tab;switchPanel('Activity')}
function activityContent(tab){
 const items=db.messages.filter(m=>(!m.direct||m.direct.includes(actor))&&(tab==='All'||(tab==='DMs'?!!m.direct:tab==='Threads'?!!m.reply&&humanMessage(m):tab==='Mentions'?mentioned(m.text).includes(actor):!humanMessage(m)))).slice().sort((a,b)=>b.time.localeCompare(a.time));
 return '<section class="activitySheet"><div class="activityTabs">'+['All','Threads','Mentions','DMs','Alerts'].map(s=>btn(s,'activityTab:'+s,'tab '+(s===tab?'sel':''))).join('')+'</div>'+items.map(m=>'<button class="activityRow" data-act="commentAt:'+E(m.id)+'"><span class="chatAvatar">'+E(initials(m.by))+'</span><span class="actCopy"><span class="actTop"><b>'+E(m.by)+'</b><time>'+E(stamp(m.time))+'</time></span><span class="actText">'+E(m.text||'Shared media')+'</span>'+activityPhotos(m)+'<small>'+E(m.direct?'Direct message':(m.reply?'Thread in #':'#')+channelOf(m))+'</small></span>'+(!seen(m)&&m.by!==actor?'<i class="readDot" aria-label="Unread"></i>':'')+'</button>').join('')+(!items.length?'<p class="empty">No activity here yet.</p>':'')+'</section>'
}
function mentionParts(text){
 const names=db.people.filter(Boolean).slice().sort((a,b)=>b.length-a.length);const result=[];let start=0;
 for(let i=0;i<text.length;i++){if(!'@#'.includes(text[i])||i>0&&!/\s/.test(text[i-1]))continue;const name=names.find(n=>text.slice(i+1,i+1+n.length).toLowerCase()===n.toLowerCase()&&!/[\p{L}\p{N}_]/u.test(text[i+1+n.length]||''));if(name){result.push({text:text.slice(start,i)},{text:text.slice(i,i+name.length+1),name});start=i+name.length+1;i=start-1}}
 result.push({text:text.slice(start)});return result
}
const mentioned=text=>[...new Set(mentionParts(text||'').map(x=>x.name).filter(Boolean))];
const markedText=text=>mentionParts(text||'').map(x=>x.name?'<mark class="personTag">'+E(x.text)+'</mark>':E(x.text)).join('');
function bindMentions(form){
 const text=form.elements.body,menu=document.createElement('div');menu.className='mentionList';menu.hidden=true;form.prepend(menu);
 function complete(){let pos=text.selectionStart,prefix=text.value.slice(0,pos),m=prefix.match(/(?:^|\s)([@#])([\p{L}\p{N} ._-]{0,50})$/u);
 menu.replaceChildren();if(!m){menu.hidden=true;return}const q=m[2].toLowerCase(),names=db.people.filter(n=>n.toLowerCase().includes(q)).slice(0,6);menu.hidden=!names.length;
 for(const n of names){const b=document.createElement('button');b.type='button';b.textContent='@'+n;b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{text.setRangeText('@'+n+' ',pos-m[2].length-1,pos,'end');menu.hidden=true;text.focus();text.dispatchEvent(new Event('input'));menu.hidden=true};menu.append(b)}}
 text.addEventListener('input',complete);text.addEventListener('blur',e=>{if(!menu.contains(e.relatedTarget))menu.hidden=true});text.addEventListener('keydown',e=>{if(e.key==='Escape')menu.hidden=true});
}
let consumeOutside=false;
window.addEventListener('pointerdown',e=>{
 consumeOutside=false;const popup=document.querySelector('.deskPop:popover-open'),dept=document.querySelector('details.depFilter[open]');const dock=document.querySelector('dialog[open] .recallDock')||(!dialogBox.open&&document.querySelector('.recallDock'));const open=popup||dept||dock;if(!open)return;
 const rect=open.getBoundingClientRect(),outside=!open.contains(e.target)||popup&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom);
 if(!outside||open===dock&&dock.closest('form').contains(e.target))return;consumeOutside=true;e.preventDefault();e.stopImmediatePropagation();if(popup)popup.hidePopover();else if(dept)dept.open=false;else{dock.closest('form').querySelector('.recall').setAttribute('aria-expanded','false');dock.remove()}
},true);
for(const type of ['pointerup','click'])window.addEventListener(type,e=>{if(!consumeOutside)return;e.preventDefault();e.stopImmediatePropagation();if(type==='click')consumeOutside=false},true);
window.addEventListener('keydown',e=>{if(e.key==='Escape'){const p=document.querySelector('.deskPop:popover-open');if(p){e.preventDefault();e.stopImmediatePropagation();p.hidePopover()}}},true);
function weekKey(){const labels=new Map();for(let i=0;i<7;i++)for(const t of dayItems(add(week,i))){
 const d=colorBy==='Project'?proj(t):colorBy==='Schedule'?timing(t)[0]:taskDepts(t).find(n=>!hiddenDepts[scope==='Mine'?'mine':'calendar'].has(n))||'No department';labels.set(d,calendarColor(t))}
 return labels.size?'<details class="weekKey"><summary>Colors by '+E(colorBy.toLowerCase())+'</summary>'+[...labels].map(([d,c])=>'<span><i style="background:'+c+'"></i>'+E(d)+'</span>').join('')+'</details>':''}
