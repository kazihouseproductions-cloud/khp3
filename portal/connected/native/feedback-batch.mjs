// Group members by stable source IDs. Keep all confirmation details separate
// from the published notes so backing out of the dialog changes nothing.
export function feedbackBatch(doc,entries,fields,actor,policy){
  const value=key=>String(fields.get(key)||"").trim();
  const assign=doc.review.assign;
  const start=assign&&value("start")||null,due=assign&&value("due")||null;
  if(start&&due&&due<start)throw Error("Check the date range.");
  const items=[],groups=new Map(),group=value("group")||"Shot";
  entries.forEach((entry,i)=>{
    if(!fields.has("pick"+i))return;
    const {source,id,version}=entry;
    const owner=assign?value("batch")||value("who"+i)||null:actor;
    const supervisor=assign?value("supervisor")||null:null;
    if(supervisor&&supervisor===owner)throw Error("Choose a different supervisor and assignee.");
    const change={intent:"create",relation:"related",title:entry.title.trim(),owner_id:owner,
      start_date:start,due_date:due};
    if(group!=="Individual"){
      if(entry.parent){
        change.parent_id=entry.parent.id;
        change.parent_version=entry.parent.version;
      }else{
        const key=group==="Scene"&&entry.scene?"Scene "+entry.scene:source.id;
        if(!groups.has(key))groups.set(key,{label:(key===source.id?source.label||"Shot "+(source.position+1):key).slice(0,240),
          owner_id:assign?value("lead")||owner:actor,feedback_ids:[]});
        groups.get(key).feedback_ids.push(id);
      }
    }
    items.push({document_id:doc.id,base_version:doc.version,source_id:source.id,revision_id:source.revision_id,
      feedback_id:id,feedback_version:version,change,department:value("department")||value("team"+i)||null,
      supervisor_id:supervisor});
  });
  if(!items.length)throw Error("Select feedback to send.");
  if(items.length>100)throw Error("Select up to 100 feedback items.");
  return {items,feedback_groups:[...groups.values()],base_version:policy};
}
