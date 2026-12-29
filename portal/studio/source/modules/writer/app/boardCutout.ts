// Flood only edge-connected background so similarly colored interior details survive.
export function clearEdgeBackdrop(pixels:Uint8ClampedArray,width:number,height:number,tolerance=36){
  if(!width||!height)return 0
  const seen=new Uint8Array(width*height),queue=new Int32Array(width*height)
  let count=0
  function flood(seed:number){
    if(seen[seed])return
    const base=seed*4,r=pixels[base],g=pixels[base+1],b=pixels[base+2],alpha=pixels[base+3]
    let head=0,tail=0
    function visit(index:number){
      if(seen[index])return
      const k=index*4
      if((pixels[k+3]<12)!==(alpha<12))return
      if(alpha>=12&&Math.max(Math.abs(pixels[k]-r),Math.abs(pixels[k+1]-g),Math.abs(pixels[k+2]-b))>tolerance)return
      seen[index]=1;queue[tail++]=index
    }
    visit(seed)
    while(head<tail){
      const i=queue[head++],x=i%width
      if(x)visit(i-1)
      if(x+1<width)visit(i+1)
      if(i>=width)visit(i-width)
      if(i+width<seen.length)visit(i+width)
    }
    for(let n=0;n<tail;n++){const k=queue[n]*4+3;if(pixels[k]){pixels[k]=0;count++}}
  }
  // Corner samples avoid treating a subject touching one edge as background.
  for(const seed of [0,width-1,(height-1)*width,width*height-1])flood(seed)
  return count
}
export async function boardCutout(src:string){
  const image=new Image();image.src=src;await image.decode()
  const scale=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight))
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable')
  ctx.drawImage(image,0,0,canvas.width,canvas.height)
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),removed=clearEdgeBackdrop(data.data,canvas.width,canvas.height)
  if(!removed||!data.data.some((value,index)=>index%4===3&&value>12))throw Error('Could not separate a subject from this background.')
  ctx.putImageData(data,0,0);return canvas.toDataURL('image/webp',.92)
}
