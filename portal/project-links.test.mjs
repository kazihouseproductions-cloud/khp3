import test from "node:test";
import assert from "node:assert/strict";
import { locateFrame, moment, sourceRoute } from "./creative-links.mjs";
import { studioSelection } from "./studio/routes.mjs";
import { sourceIndex, sourcePin, projectLinks, pinChanges, changeLink } from "./connected/project-links.mjs";

function fixture() {
  const board=(id,type,kind)=>({id,type,project:"p",name:id,record:{kind,checkpoint_id:"head"},
    scenes:[],images:[],shots:[],notes:[]});
  const cut=board("cut","SceneFlow","cut");
  const d={user:"u",boards:[cut,board("mood","Moodboard","mood"),board("script","Cutroom","script")],
    files:["video","photo"].map(id=>({project:"p",id,versions:[{id:"first"},{id:"new"}]}))};
  const row={kind:"cut",document_id:"cut",source_id:"clip",revision_id:"head",first_frame:10,end_frame:202,
    label:"Window",fps:24,speed_quarters:2,offset:12,active:"v1",
    takes:[{id:"v1",file_id:"video",version_id:"first",first:0,end:108,position:1,stage:"Blocking"}]};
  const image={kind:"mood",document_id:"mood",source_id:"picture",revision_id:"head",
    file_id:"photo",version_id:"first"};
  const scene={kind:"script",document_id:"script",source_id:"scene",revision_id:"head",label:"EXT. RIVER"};
  d.sourceIndex=sourceIndex(d,"p",[row,{...row,revision_id:"old",offset:6},image,scene]);
  const start={kind:"source",document_id:"mood",source_id:"picture",revision_id:"head"};
  const end={kind:"source",document_id:"cut",source_id:"clip",revision_id:"head",frame:123};
  const edge={start,end,category:"artwork",id:"link",version:"2",caption:"Turn",can_edit:true};
  return {cut,d,edge};
}

test("saved frame on a half-speed clip preserves its display time and exact file version",()=>{
  const {cut,d,edge}=fixture();
  const ref=moment(cut,cut.shots[0],123/24);
  assert.equal(ref.sourceTime,68/24);
  assert.deepEqual(sourcePin(d,"p",ref),edge.end);
  assert.equal(locateFrame(cut,ref).at,ref.at);
  const route=sourceRoute(d,ref);
  assert.deepEqual(route.slice(0,3),["SceneFlow","p","cut"]);
  assert.equal(studioSelection(route[3]).get("at"),String(123/24));
  assert.equal(cut.shots.length,1);
  const old={...edge,end:{...edge.end,revision_id:"old"}};
  const [link]=projectLinks(d,"p",[old]).connections;
  assert.equal(link.to.sourceTime,62/24);
  assert.equal(link.from.version,1);
  assert.equal(link.to.version,1);
  assert.throws(()=>sourcePin(d,"elsewhere",ref));
  assert.throws(()=>sourcePin(d,"p",{...ref,version:2}));
});

test("task edits retain unchanged pins and remove only a versioned link",()=>{
  const {d,edge}=fixture();
  const task={id:"work"};
  const {pins}=projectLinks(d,"p",[{...edge,end:{kind:"task",task_id:task.id,version:"3"}}]);
  d.taskReferences=pins;
  assert.deepEqual(pinChanges(d,"p",task,pins.work),{add:[],remove:[]});
  const replacement={kind:"Cutroom",id:"script",scene:"scene"};
  assert.deepEqual(pinChanges(d,"p",task,[replacement,{kind:"File",id:"photo"}]),{
    add:[{kind:"source",document_id:"script",revision_id:"head",source_id:"scene"}],
    remove:[{id:"link",version:"2"}],
  });
  pins.work[0].canEdit=false;
  assert.throws(()=>pinChanges(d,"p",task,[]));
});

test("moving a storyboard panel uses the displayed neighbor and both versions",async()=>{
  const {d,edge}=fixture();
  const other={...edge,id:"second",version:"7",end:{...edge.end,frame:138}};
  d.connections=projectLinks(d,"p",[edge,other]).connections;
  const client={
    async editConnection(id,proposal){
      assert.equal(id,"link");
      assert.deepEqual(proposal,{base_version:"2",caption:"Turn",neighbor:{id:"second",step:1,version:"7"}});
    },
    async listConnections(){return {rows:[other,{...edge,version:"3"}]};},
  };
  const updated=await changeLink(client,d,{id:"p"},{op:"movePanel",id:"link",step:1},{});
  assert.deepEqual(updated.connections.map(c=>c.id),["second","link"]);
  assert.equal(updated.connections[1].record.version,"3");
});
