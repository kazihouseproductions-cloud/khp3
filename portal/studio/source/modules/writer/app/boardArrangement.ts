export type BoardPoint={x:number;y:number}
export type BoardBox=BoardPoint&{width:number;height?:number}
export type BoardArrangement={direction:'grid'|'row'|'column';columns:number;rows?:number}
export const compactGrid:BoardArrangement={direction:'grid',columns:3}
const gap=12
const boundedColumns=(columns:number)=>Math.max(1,Math.min(12,Math.round(columns)||3))

// Reserve space row by row. Existing cards are obstacles, including cards a
// writer positioned by hand; new cards can fill gaps without moving them.
export function boardSlots(occupied:BoardBox[],arrangement:BoardArrangement=compactGrid,origin:BoardPoint={x:24,y:24}){
  const columns=arrangement.direction==='column'?1:arrangement.direction==='row'?Infinity:boundedColumns(arrangement.columns)
  const rows=arrangement.direction==='grid'&&arrangement.rows?Math.max(1,Math.round(arrangement.rows)):Infinity
  let x=origin.x,y=origin.y,bottom=y,col=0,rowsUsed=0
  function nextRow(){
    rowsUsed++
    const blockGap=rowsUsed===rows?gap*2:0
    if(blockGap)rowsUsed=0
    x=origin.x;y=Math.max(y+gap,bottom+gap)+blockGap;bottom=y;col=0
  }
  return (width=212,height=160):BoardPoint=>{
    if(col>=columns)nextRow()
    for(;;){
      const hits=occupied.filter(c=>x<c.x+c.width+gap&&x+width+gap>c.x&&y<c.y+(c.height??160)+gap&&y+height+gap>c.y)
      if(!hits.length)break
      if(columns===1){
        y=Math.max(...hits.map(c=>c.y+(c.height??160)+gap));bottom=y
      }else{
        const previous=x
        x=Math.max(...hits.map(c=>c.x+c.width+gap))
        col+=Math.max(1,Math.ceil((x-previous)/(width+gap)))
        if(col>=columns){bottom=Math.max(bottom,Math.min(...hits.map(c=>c.y+(c.height??160))));nextRow()}
      }
    }
    const point={x,y};x+=width+gap;col++;bottom=Math.max(bottom,y+height)
    return point
  }
}

// New uploads are WebP. Read the intrinsic dimensions from the header without
// decoding or copying the artwork to another shared object. Legacy images use
// their PNG/JPEG header where available.
export function boardPictureHeight(src:string,width:number){
  const comma=src.indexOf(',')
  let ratio=1
  if(comma>=0){
    try{
      const data=atob(src.slice(comma+1,comma+1+4096)),byte=(i:number)=>data.charCodeAt(i),le=(i:number)=>byte(i)+byte(i+1)*256,be=(i:number)=>byte(i)*256+byte(i+1)
      let w=0,h=0
      if(data.slice(8,12)==='WEBP'){
        const type=data.slice(12,16)
        if(type==='VP8 '){w=le(26)&16383;h=le(28)&16383}
        if(type==='VP8L'){w=(le(21)&16383)+1;h=((byte(22)>>6)+(byte(23)<<2)+((byte(24)&15)<<10))+1}
        if(type==='VP8X'){w=1+le(24)+(byte(26)<<16);h=1+le(27)+(byte(29)<<16)}
      }else if(data.slice(1,4)==='PNG'){
        w=be(16)*65536+be(18);h=be(20)*65536+be(22)
      }else if(be(0)===0xffd8){
        for(let i=2;i+9<data.length&&byte(i)===255;){
          const marker=byte(i+1)
          if([192,193,194,195].includes(marker)){h=be(i+5);w=be(i+7);break}
          const size=be(i+2);if(size<2)break;i+=size+2
        }
      }
      if(w>0&&h>0)ratio=h/w
    }catch{/* A legacy source can be an external or partial thumbnail. */}
  }
  return Math.min(590,Math.ceil(width*ratio))
}
