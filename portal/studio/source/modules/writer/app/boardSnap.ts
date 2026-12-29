export type BoardSnapLock={x?:number;y?:number}
export type SnapBox={x:number;y:number;width:number;height:number}
function closest(value:number,candidates:number[],limit:number,previous?:number){
  if(previous!==undefined&&Math.abs(value-previous)<=limit*1.8&&candidates.includes(previous))return previous
  let best:number|undefined,dist=limit+0.001
  for(const n of candidates){const d=Math.abs(n-value);if(d<dist){best=n;dist=d}}
  return best
}
// Compare world-space edges. Preserve the selection's relative placement and let
// the caller scale the capture distance to match the screen zoom.
export function snapBoardDelta(selected:SnapBox[],other:SnapBox[],dx:number,dy:number,threshold=6,lock?:BoardSnapLock){
  if(!selected.length)return {x:dx,y:dy}
  const left=Math.min(...selected.map(r=>r.x)),right=Math.max(...selected.map(r=>r.x+r.width))
  const top=Math.min(...selected.map(r=>r.y)),bottom=Math.max(...selected.map(r=>r.y+r.height))
  const x:number[]=[],y:number[]=[],near=32+threshold
  for(const b of other){
    const r=b.x+b.width,end=b.y+b.height
    if(end>=top+dy-near&&b.y<=bottom+dy+near)x.push(b.x-left,r-right,r+12-left,b.x-12-right)
    if(r>=left+dx-near&&b.x<=right+dx+near)y.push(b.y-top,end-bottom,end+12-top,b.y-12-bottom)
  }
  const snappedX=closest(dx,x,threshold,lock?.x),snappedY=closest(dy,y,threshold,lock?.y)
  if(lock){lock.x=snappedX;lock.y=snappedY}
  return {x:Math.max(-left,snappedX??dx),y:Math.max(-top,snappedY??dy)}
}
