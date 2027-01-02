import * as Y from "yjs";
import {hydrateBlocks} from "./cutroom";
import {loadMaterials} from "./materials";
import {cleanFields} from "./writing-plan.mjs";
import {visualInventory,imagesFor} from "../../studio/source/modules/writer/app/visualAssets";
import {assetStage,cellValue} from "../../studio/source/modules/writer/app/sheetData";
import {itemDescription} from "../../studio/source/modules/writer/app/itemDescription";
import {getRows} from "../../studio/source/modules/writer/app/model";
import {createProductionLocation} from "../../studio/source/modules/writer/app/propLocations";
import {readPlan,loadPlan} from "./location-plans.mjs";

// Project the same block IDs, tag ranges, metadata and approved file paths as
// the open Cutroom document. The helper never opens or saves another editor.
export function library(title:string,content:any) {
  const doc=new Y.Doc();
  try{
    const {entries,materials={}}=content;
    doc.transact(()=>{
      loadMaterials(doc,title,materials);
      hydrateBlocks(doc,entries,materials);
    });
    const {items,byBlock}=visualInventory(doc);
    const references=[...items.values()].map(asset=>{
      const key=asset.key,anchors=[...asset.scenes],pictures=imagesFor(doc,key);
      return {
        id:key,assetKey:key,name:asset.name,category:asset.category==="Character"?"Cast":asset.category==="Location"?"Locations":asset.category,
        anchors,anchor:anchors[0],plan42:doc.getMap("plans42").get(key),
        level:doc.getMap("levels59").get(key),stage:assetStage(doc,key),description:itemDescription(doc,key),
        owner:cellValue(doc,key,"Assigned to")||pictures[0]?.assignedTo,
        due:cellValue(doc,key,"Due date")||pictures[0]?.dueDate,start:cellValue(doc,key,"Start date"),
        pictures:pictures.map(image=>({url:image.src,name:image.name,type:"image/"+(image.src.match(/^data:image\/(\w+)/)?.[1]||"jpeg")})),
      };
    });
    const tags=[...byBlock].flatMap(([blockId,hits])=>hits.map(({key,start,end})=>({blockId,key,start,end})));
    return cleanFields({title,items:references,tags,rows:getRows(doc),global46:doc.getMap("plans42").get("global46")});
  }finally{doc.destroy();}
}

export function changeLocation(content:any,key:string,patch:any) {
  const materials={...content.materials};
  const set=(name:string,id:string,value:any)=>{
    const field="catalog/"+name;
    materials[field]={kind:"catalog",name,values:{...materials[field]?.values,[id]:value}};
  };
  if(patch.created49){
    const doc=new Y.Doc();
    try{
      if(createProductionLocation(doc,patch.created49)!==key)throw Error("Choose a valid location name.");
      for(const [name,label] of doc.getMap("list.Location"))set("list.Location",name,label);
    }finally{doc.destroy();}
  }
  const before=materials["catalog/plans42"]?.values[key]||{};
  set("plans42",key,cleanFields(readPlan({...loadPlan(before),...patch})));
  return {...content,materials};
}
