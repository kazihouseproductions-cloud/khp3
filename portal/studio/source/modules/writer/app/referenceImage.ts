export async function referenceThumbnail(file: File, usage: 'reference'|'icon' = 'reference'): Promise<string> {
  const icon=usage==='icon'
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const matches = (at: number, bytes: number[]) => bytes.every((byte, i) => header[at + i] === byte)
  const raster = matches(0, [0xff, 0xd8, 0xff]) || matches(0, [137, 80, 78, 71, 13, 10, 26, 10])
    || (matches(0, [82, 73, 70, 70]) && matches(8, [87, 69, 66, 80]))
  const vectorIcon=icon&&!raster&&(file.type==='image/svg+xml'||/\.svg$/i.test(file.name))
  const extraIconFormat=icon&&(matches(0,[71,73,70,56])||matches(0,[0,0,1,0])||vectorIcon)
  if (!raster && !extraIconFormat) throw new Error(icon?'Choose a PNG, JPEG, WebP, SVG, GIF, or ICO image.':'Invalid image')
  const image = new Image()
  image.decoding = 'async'
  const source=vectorIcon&&file.type!=='image/svg+xml'?file.slice(0,file.size,'image/svg+xml'):file
  const url = URL.createObjectURL(source)
  let bitmap: ImageBitmap | undefined
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Image could not be opened'))
      image.src = url
    })
    // Keep fine linework available to the zoom viewer. Individual Yjs updates are
    // base64-encoded again in transit, so cap the encoded image before storing it.
    const scale = Math.min(1, (icon ? 96 : 2048) / Math.max(image.naturalWidth, image.naturalHeight))
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('The image has no usable dimensions.')
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image conversion unavailable')
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(source, { resizeWidth: canvas.width, resizeHeight: canvas.height, resizeQuality: 'high' })
      } catch { /* Fall back to the browser's image decoder. */ }
    }
    if (!bitmap) await image.decode()
    let quality=.86
    for (;;) {
      ctx.drawImage(bitmap || image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(value => value ? resolve(value) : reject(new Error('Image could not be encoded')), 'image/webp', quality))
      if (blob.size <= (icon ? 72 : 625) * 1024) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        })
      }
      if (quality > .7) {quality=.69;continue}
      canvas.width=Math.max(1, Math.floor(canvas.width*.77))
      canvas.height=Math.max(1, Math.floor(canvas.height*.77))
    }
  } finally {
    bitmap?.close()
    URL.revokeObjectURL(url)
  }
}


export async function projectReference(file:File):Promise<string>{
  if(process.env.KHP_AUTH)return parent.qStudio.upload(file)
  return referenceThumbnail(file)
}

// Generated artwork must pass the same project and image checks as a file.
export async function storeRaster(src:string,comment=false):Promise<string>{
  if(!process.env.KHP_AUTH)return src
  const match=/^data:image\/(jpeg|png|webp);base64,(.+)$/i.exec(src)
  if(!match)throw Error("Choose a raster image.")
  const data=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0))
  const file=new File([data],"Artwork-"+crypto.randomUUID()+"."+match[1],{type:"image/"+match[1]})
  return comment?parent.qStudio.uploadComment(file):projectReference(file)
}
