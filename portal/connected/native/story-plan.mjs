import {audioRack,trackPins,sameMix} from "./sound-plan.mjs";
import {cleanFields} from "./writing-plan.mjs";
import {readPlan,loadPlan} from "./location-plans.mjs";
import { panelFields,panelImage,passes,picture,version } from "./media.mjs";

const camera = point => ({x:point?.x??0,y:point?.y??0,zoom:point?.zoom??1});
const motion = panel => ({
  cameraA:camera(panel?.cameraA),cameraB:camera(panel?.cameraB),speed:panel?.speed??1,
});
const coverage = shot => {
  const marks = shot?.passages || [];
  const derived=shot?.derived71;
  if (!marks.length && !shot?.follow71 && !shot?.excluded?.length &&
      !derived?.tags?.length && !derived?.characters?.length && !derived?.tagKeys?.length) return {};
  return {
    follow71:!!shot?.follow71, excluded:shot?.excluded||[],
    // Only the chosen excerpt is part of the board. Never copy the original
    // writer's full line (source71) into a differently shared document.
    passages:marks.map(({id,start,end,text})=>({id,start,end,text})),
    derived71:{tags:derived?.tags||[],tagKeys:derived?.tagKeys||[],characters:derived?.characters||[]},
  };
};
const schedule=shot=>Object.fromEntries(["origins41","plan62","shootDay","shootStart","shootOrder","shootMinutes",
  "map50","mapped51","angle42","zone50"].filter(key=>shot?.[key]!=null).map(key=>{
  const value=shot[key];
  return [key,typeof value==="object"?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!=null).map(k=>[k,value[k]])):value];
}));
const call = panel => panel.call45 ? {
  shootDay:panel.call45.shootDay,shootStart:panel.call45.shootStart,shootMinutes:panel.call45.shootMinutes,
} : null;
const direction = shot => ({
  ...(shot?.masterPanelId && (!shot.panels || shot.panels.some(p=>p.id===shot.masterPanelId)) && {masterPanelId:shot.masterPanelId}),
  ...schedule(shot),
  ...coverage(shot),
  heading:shot?.heading||"",location:shot?.location||"",sceneId:shot?.sceneId||"",
  action:shot?.action||"",dialogue:shot?.dialogue||"",cameraNotes:shot?.cameraNotes||"",
  camera:shot?.camera||"",tags:shot?.tags||[],tagKeys:shot?.tagKeys||[],
  characters:shot?.characters||[],extra:shot?.extra||[],
});
import { applyStoryEdit, reposition } from "../story-edits.mjs";


function storePlan(data){
  const fps=data.fps||24;
  return {
    planId:data.planId||"main",calendar42:data.calendar42||"",fps,width:data.width||1280,timeMode:data.timeMode||"Frames",
    ...(data.scenePlans51&&{scenePlans51:Object.fromEntries(Object.entries(data.scenePlans51).map(([id,v])=>[id,readPlan(v)]))}),
    defaultMaps51:data.defaultMaps51,
    ...(data.sounds39?.length&&{sounds:trackPins(data.sounds39,new Set(data.shots.map(s=>s.id)))}),
    shots:data.shots.map(shot=>({
      id:shot.id,scene:String(shot.scene),description:shot.description||"",direction:{follow71:false,excluded:[],passages:[],derived71:{tags:[],tagKeys:[],characters:[]},...direction(shot)},
      panels:shot.panels.map(panel=>({
        id:panel.id,frames:Math.max(1,Math.round(panel.duration*fps)),camera:panel.camera||"",
        caption:panel.caption||"",motion:motion(panel),...(panel.call45&&{call45:call(panel)}),
        ...Object.fromEntries(passes.filter(({key})=>panel[key]).map(({key})=>[key,{...panelImage(panel,key),sequence:0}])),
      })),
    })),
  };
}
function restorePlan(saved){
  const {shots,scenePlans51,sounds,...settings}=saved;
  return {...settings,...(sounds?.length&&{sounds39:audioRack(sounds,picture)}),...(scenePlans51&&{scenePlans51:Object.fromEntries(Object.entries(scenePlans51).map(([id,v])=>[id,loadPlan(v)]))}),
    shots:shots.map(({direction,panels,...shot})=>({...shot,...direction,panels:panels.map(p=>({
      id:p.id,call45:call(p),duration:p.frames/saved.fps,...panelFields(p),...p.motion,caption:p.caption,camera:p.camera,
    }))}))};
}

export {storePlan,restorePlan};

// Keep identity, order and integer frame counts in the shared ledger. Native
// undo/redo supplies snapshots, never replace unrelated server records with one.
export function storyPlan(content, data) {
  const current = structuredClone(content);
  const edits = [];
  function add(edit) {
    if (new TextEncoder().encode(JSON.stringify(edit)).length>64000)
      throw new Error("This change is too large to send. Shorten the selected passage.");
    edits.push(edit);
    if (edit.operation !== "panel.image") applyStoryEdit(current, edit);
  }
  function arrange(kind, items, id, at) {
    const was = items.findIndex(item => item.id === id);
    if (was !== at) add(reposition(kind + ".move",items,was,at - was));
    return items[at];
  }
  const fps=data.fps??current.fps,width=data.width??current.width??1280,timeMode=data.timeMode??current.timeMode??"Frames";
  if (fps!==current.fps || width!==(current.width??1280) || timeMode!==(current.timeMode??"Frames"))
    add({operation:"story.settings",id:data.documentId,fps,width,timeMode});
  if(Object.hasOwn(data,"bible39")||data.scenePlans51||data.defaultMaps51){
    const before=cleanFields({bible39:current.bible39||null,scenePlans51:current.scenePlans51||{},defaultMaps51:current.defaultMaps51||{}});
    const scenePlans51=data.scenePlans51?Object.fromEntries(Object.entries(data.scenePlans51).map(([k,v])=>[k,readPlan(v)])):before.scenePlans51;
    const fields=cleanFields({bible39:Object.hasOwn(data,"bible39")?data.bible39||null:before.bible39,
      scenePlans51,defaultMaps51:data.defaultMaps51||before.defaultMaps51});
    if(JSON.stringify(fields)!==JSON.stringify(before))
      add({operation:"story.maps",id:data.documentId,bible39:null,...fields});
  }
  if (Object.hasOwn(data,"scriptRows")) {
    const source = data.scriptRows?.length ? {
      name:data.scriptName,rows:data.scriptRows.map(({id,type,text})=>({id,type,text})),
    }:null;
    const currentSource=current.script ? {
      name:current.script.name,rows:current.script.rows.map(({id,type,text})=>({id,type,text})),
    } : null;
    if (JSON.stringify(source)!==JSON.stringify(currentSource))
      add({operation:"story.script",id:data.documentId,script:source});
  }
  for (const [i,shot] of data.shots.entries()) {
    const {id,description=""} = shot,scene=String(shot.scene);
    if (!current.shots.some(s=>s.id === id)) add({
      operation:"shot.append",id,scene,description,panel:shot.panels[0].id,
    });
    const saved = arrange("shot",current.shots,id,i);
    if (saved.description !== description) add({ operation:"shot.description", id, value:description });
    for (const [j,p] of shot.panels.entries()) {
      const frames = Math.max(1,Math.round(p.duration * current.fps));
      const caption = p.caption || "";
      if (!saved.panels.some(a=>a.id===p.id)) add({
        operation:"panel.append",id:p.id,shot:id,frames,caption,
      });
      const old = arrange("panel",saved.panels,p.id,j);
      for (const {key,slot} of passes) {
        if (p[key] && (!old[key] || p[key]!==picture(old[key])))
          add({operation:"panel.image",id:p.id,slot,...panelImage(p,key)});
      }
      for(const note of p.review59||[]){
        const savedNote=old.review59?.find(n=>n.id===note.id);
        if(!savedNote){
          // Copies may still reference another panel's comments in the native undo stack.
          if(note.author_id||content.shots.some(s=>s.panels.some(item=>item.review59?.some(n=>n.id===note.id))))continue;
          add({operation:"panel.feedback",id:p.id,note:{id:note.id,text:note.text||"",frame:note.frame??null,
            image:note.image?version(note.image):null}});
        }
        if(!!savedNote?.done!==!!note.done)
          add({operation:"panel.resolve",id:p.id,review_id:note.id,previous:!!savedNote?.done,done:!!note.done});
      }
      if (Object.hasOwn(p,"call45") && JSON.stringify(call(p))!==JSON.stringify(call(old)))
        add({operation:"panel.call",id:p.id,call45:call(p)});
      if (JSON.stringify(motion(p))!==JSON.stringify(motion(old.motion)))
        add({operation:"panel.motion",id:p.id,motion:motion(p)});
      if (old.frames !== frames) add({ operation:"panel.retime", id:p.id, frames, previous:old.frames });
      for (const key of ["camera","caption"]) {
        const value = p[key] || "";
        if (old[key] !== value) add({ operation:"panel."+key, id:p.id, value });
      }
    }
    const fields = direction(shot);
    if (saved.scene!==scene || JSON.stringify(fields)!==JSON.stringify(direction(saved.direction)))
      add({operation:"shot.direction",id,scene,direction:fields});
    for (const panel of saved.panels.slice(shot.panels.length))
      add({ operation:"panel.remove",id:panel.id });
  }
  for (const shot of current.shots.slice(data.shots.length))
    add({ operation:"shot.remove",id:shot.id });
  if(Array.isArray(data.sounds39)){
    const sounds=trackPins(data.sounds39,new Set(data.shots.map(s=>s.id)));
    if(!sameMix(sounds,current.sounds||[]))
      add({operation:"story.mix",id:data.documentId,sounds});
  }
  return edits;
}
