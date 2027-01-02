import assert from "node:assert/strict";
import test from "node:test";
import {sceneBoard,sceneShots,shotRange} from "../../portal/connected/native/scene-links.mjs";
import {deskCut} from "../../portal/studio/source/modules/previews.mjs";

const rows=[
  {id:"a",type:"Scene Heading",info:{sceneNumber:"1A"}},
  {id:"x",type:"Action"},
  {id:"b",type:"Scene Heading"},
];
test("Script uses stable scene IDs before numbered matches",()=>{
  const source={shots:[{scene:"1A",sceneId:"b"},{scene:"02"},{scene:"1a"},{scene:"2",sceneId:"missing"}]};
  const linked=sceneBoard(source,rows);
  assert.deepEqual(linked.shots.map(s=>s.sceneId),["b","b","a","missing"]);
  assert.equal(source.shots[1].sceneId,undefined);
  assert.deepEqual(sceneShots([{scene:"1a"},{scene:"02"}],rows,"a","",linked),[{scene:"1a"}]);
  assert.deepEqual(sceneShots([{scene:"02"}],rows,"x"),[]);
  assert.equal(sceneBoard({shots:[{scene:1}]},[]).shots[0].sceneId,undefined);
});
test("Scene card loops only the selected edit and keeps its in point",()=>{
  const rows=[
    {sequenceId:"old",id:"x",start:1,length:400,url:"v1"},
    {sequenceId:"main",id:"n",start:14,length:2,url:"v2"},
    {sequenceId:"main",id:"m",start:3,length:4,url:"v3"},
    {sequenceId:"main",id:"z",start:0,length:1},
  ];
  assert.deepEqual(shotRange(rows,"main"),{id:"m",at:3,rangeStart:3,rangeEnd:16});
  assert.equal(shotRange([{id:"blank"}]),null);
});
test("Preview and signed-in cut players choose the same visible layer",()=>{
  const clip={start:1,length:4};
  const data={saved:{project:{layers:[{id:"a",muted:true},{id:"b",visible:false}],
    clips:[{...clip,id:"base",layerId:"a"},{...clip,id:"top",layerId:"b"}]}},shots:[{id:"base",speed:0.25,offset:3}]};
  const cut=deskCut(data);
  assert.equal(cut.at(0),undefined);
  assert.equal(cut.at(1).id,"base");
  assert.equal(cut.at(1).speed,0.25);
  assert.equal(cut.at(1).muted,true);
  assert.equal(cut.at(5),undefined);
});
