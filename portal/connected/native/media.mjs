export function picture(pin) {
  return "/api/v1/files/"+pin.file_id+"/versions/"+pin.version_id+"/content";
}

export function version(url) {
  const match = /^\/api\/v1\/files\/([a-f0-9-]{36})\/versions\/([a-f0-9-]{36})\/content$/.exec(url);
  if (!match) throw new Error("Choose a verified project file.");
  return {file_id:match[1],version_id:match[2]};
}

export const passes = [
  {key:"image",slot:"panel_image"},
  {key:"rough",slot:"panel_rough"},
  {key:"colorStudy",slot:"panel_color"},
];

export function panelFields(panel) {
  const fields = artFields(panel.image);
  for (const {key} of passes.slice(1)) {
    if (!panel[key]) continue;
    const {image,layers,artWidth}=artFields(panel[key]);
    fields[key]=image;
    if (layers) {
      fields[key+"Layers"]=layers;
      fields[key+"Width"]=artWidth;
    }
  }
  return fields;
}

export function artFields(image) {
  if (!image) return {image:""};
  const {artwork}=image;
  return {
    image:picture(image),
    ...(artwork ? {artWidth:artwork.width,layers:artwork.layers.map(({image,...plane})=>({
      ...plane,url:image?picture(image):undefined,
    }))}:{}),
  };
}

export function panelImage(panel,key="image") {
  const layers = key==="image" ? panel.layers : panel[key+"Layers"];
  const artwork = layers?.length ? {
    width:key==="image" ? panel.artWidth : panel[key+"Width"],
    layers:layers.map(({id,name,group,x,y,rotation,opacity,scale,hidden,url})=>({
      id,name,group:group||"",x,y,rotation,opacity,scale,hidden:!!hidden,image:url?version(url):null,
    })),
  } : null;
  return {...version(panel[key]),artwork};
}
