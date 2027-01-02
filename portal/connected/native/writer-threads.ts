import * as Y from "yjs";
import { picture,version } from "./media.mjs";

const fields=["id","author","authorId","createdAt","body"];
type Shared=Y.Map<unknown>;
const references=[
  ["messageReferences","refs"],["messageItemTags","tags"],["messageItemRecipients","recipients"],
];

export function readDiscussionLinks(doc:Y.Doc) {
  const targets=Object.fromEntries(doc.getMap("messageAssetTargets"));
  const filters=Object.fromEntries(doc.getMap("itemDiscussionSources"));
  const photos=[...doc.getMap("messagePhotoLinks").values()];
  if(photos.length||Object.keys(targets).length||Object.keys(filters).length)
    return {references:{targets,filters,photos}};
  return {};
}

function loadDiscussionLinks(doc:Y.Doc,links:any) {
  const targets=doc.getMap("messageAssetTargets"),filters=doc.getMap("itemDiscussionSources");
  const photos=doc.getMap("messagePhotoLinks");
  targets.clear();filters.clear();photos.clear();
  for(const [id,target] of Object.entries(links?.targets||{}))targets.set(id,target);
  for(const [id,value] of Object.entries(links?.filters||{}))filters.set(id,value);
  for(const link of links?.photos||[]){
    const {imageId,ref}=link;
    photos.set(JSON.stringify([imageId,ref.kind,ref.id]),link);
  }
  for(const [table] of references)doc.getMap(table).clear();
}


// Never place blobs, data URLs or a different document's private uploads in
// a journal entry. The room verifies new pins against the posting account.
export function readMessageImages(doc:Y.Doc) {
  const byMessage=new Map<string,unknown[]>();
  for(const item of doc.getMap<any>("feedbackAttachments").values()){
    const images=byMessage.get(item.messageId)||[];
    images.push({id:item.id,name:item.name,added:item.added,...version(item.src)});
    byMessage.set(item.messageId,images);
  }
  return (key:string)=>{
    const images=byMessage.get(key);
    const value:Record<string,any>=images?{images}:{};
    for(const [table,field] of references){
      const refs=doc.getMap<any>(table).get(key);
      if(refs?.length)value[field]=refs;
    }
    return value;
  };
}

export function loadMessageImages(doc:Y.Doc,message:any) {
  const store=doc.getMap("feedbackAttachments");
  for(const [table,field] of references)if(message[field]?.length)doc.getMap(table).set(message.id,message[field]);
  for(const {id,added,name,file_id,version_id} of message.images||[]){
    store.set(id,{id,added,name,src:picture({file_id,version_id}),messageId:message.id,
      author:message.author,authorId:message.authorId});
  }
}

export function loadBoardMessages(doc:Y.Doc,layout:any,local:(id:string)=>string){
  const roots=doc.getMap<Shared>("boardDiscussions");
  const replies=doc.getMap("boardDiscussionReplies");
  roots.clear();replies.clear();doc.getMap("feedbackAttachments").clear();
  loadDiscussionLinks(doc,layout.references);
  loadArt(doc,layout.artwork);
  const groups:[string,any][]=[...Object.entries(layout.cards),["",{discussion:layout.discussions}]];
  for(const [id,detail] of groups){
    for(const note of detail.discussion||[]){
      const root=new Y.Map<unknown>();
      for(const key of fields)root.set(key,note[key]);
      root.set("resolved",note.resolved);
      if(id)root.set("boardCardId",local(id));
      root.set("kind",note.assetKey?"asset":"project");
      for(const key of ["assetKey","groupId"])if(note[key])root.set(key,note[key]);
      roots.set(note.id,root);
      loadMessageImages(doc,note);
      for(const response of note.replies||[]){
        replies.set(response.id,{...response,images:[],thread:note.id});
        loadMessageImages(doc,response);
      }
    }
  }
}


export function readArt(doc:Y.Doc){
  const imagePins=readMessageImages(doc);
  const message=(id:string,v:any)=>({id,createdAt:v.time,authorId:v.writer,author:v.author,body:v.body,...imagePins(id)});
  const replies=new Map<string,unknown[]>();
  for(const [id,v] of doc.getMap<any>("artFeedbackReplies")){
    const list=replies.get(v.thread)||[];
    list.push(message(id,v));replies.set(v.thread,list);
  }
  const threads=Array.from(doc.getMap<any>("artBoardNotes"),([id,v])=>({
    ...message(id,v),scene:v.scene||"",image:v.image,whole:v.whole,x:v.x,y:v.y,
    style:doc.getMap("artTextStyles").get(id),replies:replies.get(id),
    resolved:!!doc.getMap("artFeedbackResolved").get(id),
  }));
  const changes=Array.from(doc.getMap<any>("artworkChanges"),([id,v])=>({...v,id}));
  const uploads=Object.fromEntries(Array.from(doc.getMap<any>("artworkUploads")).filter(([,v])=>v.authorId));
  const reactions=new Map<string,Map<string,string>>();
  for(const [key,id] of doc.getMap<string>("artReactions")){
    const [image,actor]=JSON.parse(key);
    if(!actor||image!==id)continue;
    const people=reactions.get(id)||new Map();
    people.set(actor,doc.getMap<string>("artReactionKinds").get(key)||"heart");
    reactions.set(id,people);
  }
  if(!threads.length&&!changes.length&&!Object.keys(uploads).length&&!reactions.size)return {};
  return {artwork:{
    ...(threads.length?{threads}:{}),...(changes.length?{changes}:{}),
    ...(Object.keys(uploads).length?{uploads}:{}),
    ...(reactions.size?{reactions:Object.fromEntries(Array.from(reactions,([id,actors])=>[id,Object.fromEntries(actors)]))}:{}),
  }};
}

function loadArt(doc:Y.Doc,art:any={}){
  const notes=doc.getMap("artBoardNotes"),styles=doc.getMap("artTextStyles");
  for(const id of notes.keys())styles.delete(id);
  const threads=doc.getMap("artFeedbackReplies"),resolved=doc.getMap("artFeedbackResolved");
  const reactions=doc.getMap("artReactions"),kinds=doc.getMap("artReactionKinds");
  const changes=doc.getMap("artworkChanges"),uploads=doc.getMap("artworkUploads");
  for(const table of [notes,threads,resolved,reactions,kinds,changes,uploads])table.clear();
  function author(msg:any){
    loadMessageImages(doc,msg);
    return {body:msg.body,writer:msg.authorId,author:msg.author,time:msg.createdAt};
  }
  for(const row of art?.threads||[]){
    const {id,scene,image,whole,x,y,style}=row;
    notes.set(id,{...author(row),id,scene,image,whole,x,y});
    if(style)styles.set(id,style);
    if(row.resolved)resolved.set(id,true);
    for(const reply of row.replies||[])threads.set(reply.id,{...author(reply),thread:id});
  }
  for(const {id,...v} of art?.changes||[])changes.set(id,v);
  for(const [id,v] of Object.entries(art?.uploads||{}))uploads.set(id,v);
  for(const [id,people] of Object.entries<any>(art?.reactions||{}))for(const [actor,kind] of Object.entries(people)){
    const key=JSON.stringify([id,actor]);
    reactions.set(key,id);
    kinds.set(key,kind);
  }
}

export function readBoardMessages(doc:Y.Doc){
  const images=readMessageImages(doc);
  const responses=new Map<string,unknown[]>(), cards=new Map<string,unknown[]>();
  for(const reply of doc.getMap<any>("boardDiscussionReplies").values()){
    const list=responses.get(reply.thread)||[];
    list.push({...Object.fromEntries(fields.map(key=>[key,reply[key]])),...images(reply.id)});
    responses.set(reply.thread,list);
  }
  for(const [id,row] of doc.getMap<Shared>("boardDiscussions")){
    const card=String(row.get("boardCardId")||"");
    const scope=card?{}:{assetKey:row.get("assetKey"),groupId:row.get("groupId")};
    const list=cards.get(card)||[], replies=responses.get(id);
    list.push({...scope,...Object.fromEntries(fields.map(key=>[key,row.get(key)])),...images(id),
      resolved:!!row.get("resolved"),...(replies?{replies}:{})});
    cards.set(card,list);
  }
  return (id:string)=>cards.get(id);
}
