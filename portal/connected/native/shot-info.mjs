// Keep the same keys as the original Info panel. Project and revision
// references, files and other workspace state do not belong in shot notes.
function check(ok) {
  if(!ok)throw Error("Check the shot text, tags and camera settings.");
}
function text(value){
  check(typeof value==="string" && value.length<=2048 && !value.includes("\0"));
  return value;
}
function numeric(value,min,max){
  check(Number.isFinite(value)&&value>=min&&value<=max);
  return value;
}
function point({x=0,y=0,zoom=1}={}){
  return {x:numeric(x,-50,50),y:numeric(y,-50,50),zoom:numeric(zoom,1,4)};
}
function marker(value) {
  if(!value)return null;
  const entry={id:text(value.id),name:text(value.name)};
  for(const key of ["owner","mapKey","kind"])if(value[key]!=null)entry[key]=text(value[key]);
  return entry;
}

export function shotInfo(row={}){
  check(row && typeof row==="object" && !Array.isArray(row));
  const out={};
  for(const key of ["Description","Action","Dialogue","Location","Camera","CameraCodes"]){
    if(row[key]!=null && row[key]!=="")out[key]=text(row[key]);
  }
  if(row.motion59){
    const {cameraA,cameraB,speed=1}=row.motion59;
    out.motion59={cameraA:point(cameraA),cameraB:point(cameraB),speed:numeric(speed,.5,3)};
  }
  if(row.map59){
    const {map50="",angle42,zone50}=row.map59;
    out.map59={map50:text(map50),angle42:marker(angle42),zone50:marker(zone50)};
  }
  for(const key of ["tags59","people59","excluded"]){
    const values=row[key];
    if(values==null)continue;
    check(Array.isArray(values)&&values.length<=128);
    if(values.length)out[key]=values.map(text);
  }
  if(row.categories41){
    const names=Object.keys(row.categories41).sort();
    check(names.length<=128);
    if(names.length)out.categories41=Object.fromEntries(names.map(name=>{
      const category=row.categories41[name];
      check(["Cast","Locations","Props"].includes(category));
      return [text(name),category];
    }));
  }
  return out;
}
