// Place each rectangle at the highest available position, preserving reading order on ties.
export function packBreakdown(width:number,sizes:{width:number;height:number}[],gap=7){
 const placed:{x:number;y:number;width:number;height:number}[]=[]
 for(const size of sizes){
   const w=Math.min(width,size.width),xs=[0,...placed.map(r=>r.x+r.width+gap)].filter(x=>x+w<=width+0.5)
   let left=0,top=Infinity
   for(const x of xs){
     let y=0
     for(const r of placed.filter(r=>r.x<x+w+gap&&x<r.x+r.width+gap).sort((a,b)=>a.y-b.y)){
       if(y+size.height+gap<=r.y)break
       y=Math.max(y,r.y+r.height+gap)
     }
     if(y<top||(y===top&&x<left)){left=x;top=y}
   }
   placed.push({x:left,y:top,width:w,height:size.height})
 }
 return placed
}
