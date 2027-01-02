import { version } from "./media.mjs";

export function filesForTake(attachments,picture){
  if(!attachments?.files?.length)return {};
  const files=attachments.files;
  const ref=id=>files.find(f=>f.version_id===id);
  const {preview,delivery}=attachments;
  const source=delivery?.source && ref(delivery.source);
  const master=delivery && ref(delivery.master);
  return {
    projectFiles:files.map(f=>({id:picture(f),name:f.name,kind:f.kind,video:f.video,image:f.image})),
    ...(preview && {highResPreview:picture(ref(preview))}),
    ...(master && {delivery:{master:picture(master),masterName:master.name,at:delivery.at,
      source:source?picture(source):"",sourceName:source?.name||""}}),
  };
}

export function planFiles(id,current,versionRow){
  const attachments=current.attachments;
  const old=attachments?.files||[];
  const files=(versionRow.projectFiles||[]).map(f=>({
    ...version(f.id),name:f.name,kind:f.kind,video:!!f.video,image:!!f.image,
  }));
  const pin=url=>url?version(url).version_id:null;
  const preview=pin(versionRow.highResPreview);
  const d=versionRow.delivery;
  const delivery=d?{master:pin(d.master),source:pin(d.source)}:null;
  if(files.length===old.length && old.every((f,i)=>f.version_id===files[i].version_id && f.kind===files[i].kind)
    && preview===(attachments?.preview??null) && (delivery?.master??null)===(attachments?.delivery?.master??null)
    && (delivery?.source??null)===(attachments?.delivery?.source??null))return [];
  return [{operation:"take.files",id,take_id:current.id,attachments:{files,preview,delivery}}];
}

export function recoverFiles({files,preview,delivery},uuid){
  const bad=()=>{throw Error("Check each file and delivery selection.")};
  if(!Array.isArray(files)||files.length>64||new Set(files.map(f=>f.version_id)).size!==files.length)bad();
  const clean=files.map(({file_id,version_id,name,kind,image,video})=>{
    if(!uuid(file_id)||!uuid(version_id)||typeof name!=="string"||!name.length||name.length>255||
       !["High-res","Project / docs"].includes(kind)||typeof image!=="boolean"||typeof video!=="boolean")bad();
    return {file_id,version_id,kind,name,image,video};
  });
  const match=(id,kind)=>clean.find(f=>f.version_id===id&&f.kind===kind);
  if(preview!==null&&!match(preview,"High-res"))bad();
  if(delivery && (!match(delivery.master,"High-res") ||
     (delivery.source!==null&&!match(delivery.source,"Project / docs"))))bad();
  return {files:clean,preview,delivery:delivery?{master:delivery.master,source:delivery.source}:null};
}
