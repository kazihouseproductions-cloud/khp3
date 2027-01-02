import * as Y from "yjs";
import {boardImageOwner} from "../../studio/source/modules/writer/app/projectBoard";
import {picture,version} from "./media.mjs";
import {cleanFields} from "./writing-plan.mjs";
import {writeField} from "../../studio/source/modules/writer/app/treatments";

export function readArtwork(doc:Y.Doc,result:Record<string,any>){
  for(const [id,row] of doc.getMap<Y.Map<any>>("referenceGallery")){
    const owner=row.get("owner"),src=row.get("src");
    if(!src||owner===boardImageOwner)continue;
    const title=row.get("titleText")?.toString()||"",caption=row.get("captionText")?.toString()||"";
    result[id]={kind:"artwork",owner,image:version(src),photo:{
      name:row.get("name")||"Reference",stage:row.get("stage")||"Concept",added:row.get("added")||0,
      title:row.get("titleEdited")||title?title:undefined,caption,
      style:doc.getMap("artTextStyles").get(id),crop:doc.getMap("photoFrames").get(id),
    },assignedTo:row.get("assignedTo"),dueDate:row.get("dueDate"),
      description:row.get("descriptionText")?.toString()||undefined,revisedAt:row.get("revisedAt")};
  }
  for(const [id,row] of doc.getMap<Y.Map<any>>("dreamReferences")){
    const name=row.get("name")?.toString()||"";
    result[id]={kind:"artwork",owner:"@dream",image:version(row.get("src")),
      dreamDepartment:row.get("category")||"",dreamScene:row.get("scene")||"",photo:{
        name:name||"Untitled reference",stage:row.get("stage")||"Concept",added:row.get("added")||0,
        title:name,caption:row.get("caption")?.toString()||"",
        style:doc.getMap("artTextStyles").get(id),crop:doc.getMap("photoFrames").get(id),
      },assignedTo:row.get("assignedTo"),dueDate:row.get("dueDate"),
      description:row.get("descriptionText")?.toString()||undefined,revisedAt:row.get("revisedAt")};
  }
  for(const [id,reel] of doc.getMap("productionReels"))result[id]=reel;
}

export function loadArtwork(doc:Y.Doc,materials:Record<string,any>={}){
  const pictures=doc.getMap<Y.Map<any>>("referenceGallery");
  const dreams=doc.getMap<Y.Map<any>>("dreamReferences");
  for(const id of [...dreams.keys()])if(materials[id]?.owner!=="@dream")dreams.delete(id);
  const reels=doc.getMap("productionReels");
  for(const [id,row] of [...pictures])if(row.get("owner")!==boardImageOwner&&(materials[id]?.kind!=="artwork"||materials[id].owner==="@dream"))pictures.delete(id);
  reels.clear();
  for(const [id,raw] of Object.entries(materials)){
    if(raw.kind==="reel"){reels.set(id,cleanFields(raw));continue;}
    if(raw.kind!=="artwork")continue;
    const {owner,image,photo,revisedAt,assignedTo,dueDate,description}=cleanFields(raw);
    const dream=owner==="@dream",gallery=dream?dreams:pictures;
    const row=gallery.get(id)||new Y.Map<any>();
    if(!gallery.has(id))gallery.set(id,row);
    const source=dream?{category:raw.dreamDepartment||"",scene:raw.dreamScene||""}:{owner,name:photo.name};
    const upload=doc.getMap<any>("artworkUploads").get(id);
    const data={...source,src:picture(image),stage:photo.stage,added:photo.added,
      uploaderId:upload?.authorId,uploaderName:upload?.author,
      titleEdited:photo.title!=null,captionEdited:!!photo.caption,revisedAt,assignedTo,dueDate};
    for(const [key,value] of Object.entries(data)){
      if(value==null)row.delete(key);
      else if(row.get(key)!==value)row.set(key,value);
    }
    const fields=dream?{name:photo.title,caption:photo.caption}:{titleText:photo.title,captionText:photo.caption};
    for(const [name,v] of Object.entries({...fields,descriptionText:description})){
      if(!row.has(name))row.set(name,new Y.Text(v||""));
      else if(row.get(name).toString()!==(v||""))writeField(row,name,v||"");
    }
    for(const [k,value] of [["artTextStyles",photo.style],["photoFrames",photo.crop]] as const){
      if(value)doc.getMap(k).set(id,value);else doc.getMap(k).delete(id);
    }
  }
}
