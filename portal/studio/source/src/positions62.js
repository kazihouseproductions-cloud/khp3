// Shared by the module endpoint and the workspace switcher.
function position62(state,scope,name){
 const id=scope.slice(2),p=scope.startsWith('p/')?state.tasks.find(t=>t.id===id):null
 const rows=[...(p?.projectTeams||[]),...(state.subteams||[]).filter(t=>t.dept===id||p?.roster?.includes('Team/'+t.id))]
 const roles=rows.filter(t=>t.members?.includes(name)&&t.access62?.[name]).map(t=>t.access62[name])
 if(!roles.length)return null
 return [...new Set(roles.flatMap(r=>Array.isArray(r.tabs)?r.tabs:[]))]
}
function positionLevel62(state,scope,name,key,lead){
 if(lead)return 'Edit'
 const tabs=position62(state,scope,name)
 const level=state.suite?.[scope]?.roles?.[name]?.[key]||'View'
 if(!tabs)return level
 return tabs.some(t=>t.startsWith(key+'/'))?level:'Off'
}
