import {picture,version} from "./media.mjs";

// The Map component uses image URLs, the journal stores only scoped version pairs.
export function planMedia(plan,convert){
  function point(value){
    if(!value)return value;
    return {...value,photo:value.photo?convert(value.photo):undefined,photos:value.photos?.map(convert)};
  }
  const out={...plan};
  for(const name of ["map","zoneMap","blueprint","model46"]){
    if(out[name])out[name]=convert(out[name]);else delete out[name];
  }
  for(const name of ["point","pin"])if(out[name])out[name]=point(out[name]);
  for(const name of ["angles","zones46"])if(out[name])out[name]=out[name].map(point);
  return out;
}

export const readPlan=plan=>planMedia(plan,version);
export const loadPlan=plan=>planMedia(plan,picture);
