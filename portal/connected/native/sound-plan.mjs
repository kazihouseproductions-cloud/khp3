import { version } from "./media.mjs";

const formats=["wav","mp3","ogg","flac","matroska","mov"];
const codecs=["pcm_u8","pcm_s16le","pcm_s24le","pcm_s32le","pcm_f32le","mp3","aac","flac","vorbis","opus"];
const samples=n=>Number.isInteger(n)&&n>=0&&n<=172800000;
export function recoverMix(tracks,uuid){
  if(!Array.isArray(tracks)||tracks.length>32||new Set(tracks.map(t=>t.id)).size!==tracks.length)
    throw Error("Choose up to 32 distinct audio tracks.");
  return tracks.map(({id,file_id,version_id,anchor,pin,offset,gain,muted,name,sound})=>{
    if(![id,file_id,version_id,anchor].every(v=>uuid(v)) || !samples(pin) || !samples(offset) ||
       !Number.isFinite(gain) || gain<0 || gain>1 || typeof muted!=="boolean" ||
       typeof name!=="string" || !name.length || name.length>255 || name.includes("\0") ||
       !sound || !samples(sound.samples) || offset>=sound.samples ||
       !formats.includes(sound.container) || !codecs.includes(sound.codec))
      throw Error("Reopen the cut and check the audio file and placement.");
    return {id,file_id,version_id,anchor,pin,offset,gain,muted,name,
      sound:{container:sound.container,codec:sound.codec,samples:sound.samples}};
  });
}

export function audioRack(tracks=[],picture){
  return tracks.map(t=>({id:t.id,url:picture(t),name:t.name,anchor:t.anchor,
    pin:t.pin/48000,offset:t.offset/48000,gain:t.gain,muted:t.muted,
    duration:t.sound.samples/48000,sound:{...t.sound}}));
}

export function trackPins(rows,anchors){
  return (rows||[]).filter(t=>anchors.has(t.anchor)).map(t=>({
    id:t.id,...version(t.url),name:t.name,anchor:t.anchor,pin:Math.round((t.pin||0)*48000),
    offset:Math.round((t.offset||0)*48000),muted:!!t.muted,gain:t.gain??1,sound:t.sound,
  }));
}

export function sameMix(tracks,before){
  return tracks.length===before.length && tracks.every((t,i)=>{
    const old=before[i];
    return ["id","file_id","version_id","anchor","pin","offset","muted","gain"].every(k=>t[k]===old[k]);
  });
}

export function mixPlan(content,project){
  const anchors=new Set(project.clips.filter(c=>c.layerId==="parent").map(c=>c.id));
  const tracks=trackPins(project.sounds39,anchors);
  const before=(content.sounds||[]).filter(t=>anchors.has(t.anchor));
  return sameMix(tracks,before)?[]:[{operation:"cut.mix",id:content.id,version:content.mix_version??0,sounds:tracks}];
}
