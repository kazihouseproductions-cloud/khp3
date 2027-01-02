// Signed-in media always resolves to the exact version under the current session.
export function studioMedia(src:string){
  if(process.env.KHP_AUTH)return /^\/api\/v1\/files\/[a-f0-9-]{36}\/versions\/[a-f0-9-]{36}\/content$/i.test(src)
  return /^\/media\/[a-f0-9-]{36}$/i.test(src)
}

export function studioImage(src:string){
  return studioMedia(src)||(!process.env.KHP_AUTH&&src==='/signal-still.webp')||
    /^data:image\/(?:jpeg|png|webp);base64,/i.test(src)
}
