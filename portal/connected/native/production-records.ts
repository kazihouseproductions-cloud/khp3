import * as Y from "yjs";
import {cleanFields} from "./writing-plan.mjs";
import {writeField} from "../../studio/source/modules/writer/app/treatments";

type Row=Y.Map<any>;
const lists=[["beats","beat",["title","description"]],["alternateDialogue","dialogue",["text"]]] as const;

export function readRecords(doc:Y.Doc,result:Record<string,any>){
  for(const [name,kind] of lists){
    doc.getArray<Row>(name).toArray().forEach((row,position)=>{
      const {id,...fields}=row.toJSON();
      result[id]={...fields,kind,position};
    });
  }
  for(const [id,row] of doc.getMap<Row>("shootingTakes")){
    const fields=row.toJSON();
    result[id]={...fields,kind:"shooting",marks:Object.values(fields.marks)};
  }
}

function update(row:Row,name:string,value:any){
  if(JSON.stringify(cleanFields(row.get(name)))!==JSON.stringify(value))row.set(name,value);
}

export function loadRecords(doc:Y.Doc,materials:Record<string,any>){
  for(const [name,kind,rich] of lists){
    const items=doc.getArray<Row>(name);
    const ordered=Object.entries(materials).filter(([,row])=>row.kind===kind)
      .sort(([a,x],[b,y])=>x.position-y.position||a.localeCompare(b));
    // Keep the original Y.Text objects for unchanged rows and anchored selections.
    const ids=new Set(ordered.map(([id])=>id));
    for(let i=items.length-1;i>=0;i--)if(!ids.has(items.get(i).get("id")))items.delete(i,1);
    ordered.forEach(([id,v],index)=>{
      let row=items.get(index);
      if(!row||row.get("id")!==id){
        const later=items.toArray().findIndex(r=>r.get("id")===id);
        if(later>=0)items.delete(later,1);
        row=new Y.Map();row.set("id",id);items.insert(index,[row]);
      }
      const data=cleanFields(v);
      delete data.position;delete data.kind;
      for(const k of [...row.keys()])if(k!=="id"&&!Object.hasOwn(data,k))row.delete(k);
      for(const [k,value] of Object.entries(data)){
        if(!(rich as readonly string[]).includes(k))update(row,k,value);
        else if(!row.has(k))row.set(k,new Y.Text(String(value)));
        else if(row.get(k).toString()!==value)writeField(row,k,String(value));
      }
    });
  }
  const takes=doc.getMap<Row>("shootingTakes");
  for(const id of [...takes.keys()])if(materials[id]?.kind!=="shooting")takes.delete(id);
  for(const [id,v] of Object.entries(materials)){
    if(v.kind!=="shooting")continue;
    if(!takes.has(id))takes.set(id,new Y.Map());
    const take=takes.get(id)!;
    const data=cleanFields(v);
    delete data.kind;
    for(const k of [...take.keys()])if(!Object.hasOwn(data,k))take.delete(k);
    for(const [k,value] of Object.entries(data))if(k!=="marks")update(take,k,value);
    if(!take.has("marks"))take.set("marks",new Y.Map());
    const marks=take.get("marks") as Row;
    const keep=new Set<string>();
    for(const passage of data.marks){
      const key=JSON.stringify([passage.id,passage.start,passage.quote]);
      keep.add(key);update(marks,key,passage);
    }
    for(const key of [...marks.keys()])if(!keep.has(key))marks.delete(key);
  }
}
