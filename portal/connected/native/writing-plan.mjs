// Optional values are absent in the Studio maps and nullable in snapshots.
export function cleanFields(value) {
  // Build arrays in the editor realm. Yjs checks the constructor of shared values.
  if(Array.isArray(value)) return Array.from(value,cleanFields);
  if(!value || typeof value!=="object") return value;
  return Object.fromEntries(Object.keys(value).sort().filter(key=>value[key]!=null &&
    !(key==="attributes" && !Object.keys(value[key]).length)).map(key=>[key,cleanFields(value[key])]));
}

const marks = runs => (runs||[]).map(run=>[run.insert,Object.entries(run.attributes||{}).sort()]);
const normalize = item => item.kind==="block"
  ? [item.id,item.type,item.text,!!item.pageBreak,marks(item.runs),cleanFields(item.info||{})]
  : item.kind==="slide"
    ? [item.id,item.title,item.body]
    : [item.id,item.align || "",item.list?.kind||"",item.list?.depth||0,item.list?.base||"",
      marks(item.runs)];

const same = (a,b) => JSON.stringify(normalize(a))===JSON.stringify(normalize(b));

function splice({entries}, next) {
  let left=0, end=entries.length, limit=next.length;
  while (left<end && left<limit && same(entries[left],next[left])) left++;
  while (end>left && limit>left && same(entries[end-1],next[limit-1])) { end--;limit--; }
  if (left===end && limit===left) return [];
  const edit={
    operation:"writer.splice",after:entries[left-1]?.id??null,before:entries[end]?.id??null,
    remove:entries.slice(left,end).map(row=>row.id),entries:next.slice(left,limit),
  };
  if (!next.length || edit.entries.length>512 || edit.remove.length>512 ||
      new TextEncoder().encode(JSON.stringify(edit)).byteLength>64000)
    throw new Error("This change is too large to save at once. Split it into smaller edits.");
  return [edit];
}

export function writingPlan(current, next) {
  if(Array.isArray(next)) return splice(current,next);
  const edits=splice(current,next.entries), saved=current.materials||{}, materials=next.materials||{};
  for(const key of new Set([...Object.keys(saved),...Object.keys(materials)])) {
    const material=materials[key]||null;
    if(JSON.stringify(cleanFields(saved[key]))===JSON.stringify(cleanFields(material))) continue;
    const edit={operation:"writer.material",key,material};
    if(new TextEncoder().encode(JSON.stringify(edit)).length>64000)
      throw new Error("This reference is too large for one live edit. Split it into smaller documents.");
    edits.push(edit);
  }
  return edits;
}

export function applyWriting(content,edit) {
  if(edit.operation==="writer.material"){
    content.materials??={};
    if(edit.material) content.materials[edit.key]=edit.material;
    else delete content.materials[edit.key];
    return;
  }
  const {entries}=content;
  const start = edit.after===null ? 0 : 1+entries.findIndex(r=>r.id===edit.after);
  if (start===0 && edit.after!==null) return;
  if (edit.remove.some((id,i)=>entries[start+i]?.id!==id) ||
    (entries[start+edit.remove.length]?.id??null)!==edit.before) return;
  entries.splice(start,edit.remove.length,...edit.entries);
}

// Both browser sessions edit a Y.Doc in their own frame. Compare typed values
// against the last state shown there. The server still validates every splice.
const equalField = (a,b) => JSON.stringify(cleanFields(a)) === JSON.stringify(cleanFields(b));
function collision() {
  throw new Error("A collaborator changed the same content. Copy your unsaved edits before reopening.");
}
function choose(base, local, peer) {
  if (equalField(base,local) || equalField(local,peer)) return peer;
  if (equalField(base,peer)) return local;
  return collision();
}

function mergeRange(original, local, peer) {
  const change = next => {
    let start=0, end=original.length, limit=next.length;
    while(start<end && start<limit && original[start]===next[start]) start++;
    while(start<end && start<limit && original[end-1]===next[limit-1]) {end--; limit--;}
    return {start,end,value:next.slice(start,limit)};
  };
  // At a shared insertion point committed text precedes the new text.
  const a=change(peer), b=change(local);
  const [first,last]=a.end<=b.start ? [a,b] : [b,a];
  if(first.end>last.start) collision();
  return [...original.slice(0,first.start),...first.value,
    ...original.slice(first.end,last.start),...last.value,...original.slice(last.end)];
}

const graphemes = Intl.Segmenter && new Intl.Segmenter(undefined,{granularity:"grapheme"});
const segments = text => graphemes ? Array.from(graphemes.segment(text),part=>part.segment) : Array.from(text);
function mergeText(base="", local="", peer="") {
  if (base===local || local===peer) return peer;
  if (base===peer) return local;
  return mergeRange(segments(base),segments(local),segments(peer)).join("");
}
function mergeRuns(original, local, peer) {
  const encode = row => {
    const rows=row.runs?.length ? row.runs : [{insert:row.text||""}];
    return rows.flatMap(run=>{
      const attributes=cleanFields(run.attributes||{});
      return segments(run.insert).map(text=>JSON.stringify([text,attributes]));
    });
  };
  const a=encode(original),b=encode(local),c=encode(peer);
  const symbols = JSON.stringify(b)===JSON.stringify(c) ? c : mergeRange(a,b,c);
  const runs=[];
  for(const symbol of symbols) {
    const [insert,attributes]=JSON.parse(symbol);
    const previous=runs.at(-1);
    if(previous && equalField(previous.attributes||{},attributes)) previous.insert+=insert;
    else runs.push(Object.keys(attributes).length?{insert,attributes}:{insert});
  }
  return runs;
}
// A reply belongs to its immutable message ID. Concurrent replies and a
// resolution on the same thread must not replace each other's messages.
function mergeMessages(base,local,peer,threads){
  const [before,mine,theirs]=[base,local,peer].map(rows=>new Map((rows||[]).map(r=>[r.id,r])));
  const result=[];
  for(const id of new Set([...theirs.keys(),...mine.keys(),...before.keys()])){
    const a=before.get(id),b=mine.get(id),c=theirs.get(id);
    if(!threads || !a || !b || !c){
      const chosen=choose(a,b,c);
      if(chosen)result.push(chosen);
      continue;
    }
    const merged={};
    for(const key of new Set([...Object.keys(a),...Object.keys(b),...Object.keys(c)])){
      if(key==="replies")continue;
      const value=choose(a[key]??null,b[key]??null,c[key]??null);
      if(value!=null)merged[key]=value;
    }
    const replies=mergeMessages(a.replies,b.replies,c.replies,false);
    if(replies.length)merged.replies=replies;
    result.push(merged);
  }
  return result;
}
function mergeFields(base={},local={},peer={}) {
  const keys=new Set([base,local,peer].flatMap(Object.keys));
  const value=(row,key)=>Object.hasOwn(row,key)?row[key]:undefined;
  const pairs=[];
  for(const key of keys){
    const entry=choose(value(base,key),value(local,key),value(peer,key));
    if(entry!=null)pairs.push([key,entry]);
  }
  return Object.fromEntries(pairs);
}
function mergeInfo(base,local,peer){
  const [original,mine,theirs]=[base,local,peer].map(r=>cleanFields(r.info||{}));
  const notes=mergeMessages(original.notes,mine.notes,theirs.notes,true);
  const languages=mergeFields(original.translations,mine.translations,theirs.translations);
  for(const info of [original,mine,theirs]){
    delete info.notes;
    delete info.translations;
  }
  const next=mergeFields(original,mine,theirs);
  if(Object.keys(languages).length)next.translations=languages;
  if(notes.length)next.notes=notes;
  return Object.keys(next).length?next:null;
}
function mergeEntry(base,local,peer) {
  if(!base || !local || !peer) return choose(base,local,peer);
  if(same(base,local) || same(local,peer)) return peer;
  if(same(base,peer)) return local;
  if(base.kind!==local.kind || peer.kind!==base.kind) collision();
  const result={...peer};
  if(base.kind==="slide") {
    for(const key of ["title","body"]) result[key]=mergeText(base[key],local[key],peer[key]);
  } else {
    result.runs=mergeRuns(base,local,peer);
    if(base.kind==="block") {
      result.text=result.runs.map(run=>run.insert).join("");
      if(!result.runs.some(run=>run.attributes)) result.runs=[];
    }
    if(base.kind==="block")result.info=mergeInfo(base,local,peer);
    const keys=base.kind==="block" ? ["type","pageBreak"] : ["list","align"];
    for(const key of keys) result[key]=choose(base[key]??null,local[key]??null,peer[key]??null);
  }
  return result;
}

export function mergeWriting(base, local, peer) {
  const ids = state => state.entries.map(row=>row.id);
  const order=choose(ids(base),ids(local),ids(peer));
  const [old,mine,theirs]=[base,local,peer].map(state=>new Map(state.entries.map(row=>[row.id,row])));
  // A deletion must never silently consume a concurrent paragraph edit.
  for (const [key,row] of old) {
    const a=mine.get(key),b=theirs.get(key);
    if ((!a && b && !same(row,b)) || (!b && a && !same(row,a))) collision();
  }
  const entries=order.map(key=>mergeEntry(old.get(key),mine.get(key),theirs.get(key)));
  const materials={};
  const keys = new Set([base,local,peer].flatMap(doc=>Object.keys(doc.materials||{})));
  for (const key of keys) {
    if(key.startsWith("catalog/")){
      const values=mergeFields(base.materials?.[key]?.values,local.materials?.[key]?.values,peer.materials?.[key]?.values);
      if(Object.keys(values).length)materials[key]={kind:"catalog",name:key.slice(8),values};
      continue;
    }
    const result=choose(base.materials?.[key],local.materials?.[key],peer.materials?.[key]);
    if(result!=null) materials[key]=result;
  }
  return {entries,materials};
}
