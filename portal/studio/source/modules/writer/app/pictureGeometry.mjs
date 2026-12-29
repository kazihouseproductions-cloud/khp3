export const clamp=v=>Math.max(0,Math.min(100,v))
export function centered(x,y,w=12,h=11){
 return {x:Math.min(100-w,clamp(x-w/2)),y:Math.min(100-h,clamp(y-h/2)),w,h}
}
export function leaders(rows){
 const labels={}
 for(const left of [true,false]){
  const side=rows.filter(r=>(r.x+r.w/2<50)===left).sort((a,b)=>a.y+a.h/2-b.y-b.h/2)
  const gap=Math.min(6,96/Math.max(1,side.length))
  let last=3-gap
  side.forEach((r,i)=>{
   last=Math.min(97-gap*(side.length-i-1),Math.max(last+gap,r.y+r.h/2))
   labels[r.id]={x:left?1:99,y:last,left}
  })
 }
 return labels
}
// Work in normalized image coordinates so the generated samples respect irregular selections.
export function samples(area){
 if(!area)return [20,50,80].map(x=>centered(x,48,15,18))
 const path=new Path2D()
 area.points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y))
 const c=document.createElement('canvas').getContext('2d')
 c.lineWidth=area.radius*2;c.lineCap='round';c.lineJoin='round'
 if(area.paint)c.stroke(path)
 else c.fill(path)
 // A summed-area table checks the entire box in constant time, including concave edges.
 const pixels=c.getImageData(0,0,100,100).data
 const sums=new Int32Array(101*101)
 const at=(x,y)=>sums[y*101+x]
 for(let y=1;y<=100;y++)for(let x=1;x<=100;x++){
  sums[y*101+x]=at(x-1,y)+at(x,y-1)-at(x-1,y-1)+Number(pixels[((y-1)*100+x-1)*4+3]>=128)
 }
 const inside=(x,y,n=0)=>{
  const l=Math.floor(x-n),t=Math.floor(y-n),r=Math.ceil(x+n),b=Math.ceil(y+n)
  return at(r,b)-at(l,b)-at(r,t)+at(l,t)===(r-l)*(b-t)
 }
 const points=[]
 for(let y=.5;y<100;y++)for(let x=.5;x<100;x++)if(inside(x,y))points.push([x,y])
 if(!points.length)return []
 const result=[]
 for(let i=0;i<3;i++){
  let best,score=0
  for(const [x,y] of points){
   const room=Math.min(x,y,100-x,100-y,...result.map(r=>Math.max(Math.abs(x-r.x-r.w/2)-r.w/2,Math.abs(y-r.y-r.h/2)-r.h/2)-.5))
   if(room<1)continue
   let size=0
   for(let n=1;n<=Math.min(7,room);n++){
    if(!inside(x,y,n))break
    size=n
   }
   const value=size*100-Math.hypot(x-(20+i*30),y-50)*.25
   if(value>score){best=centered(x,y,size*2,size*2);score=value}
  }
  if(!best)break
  result.push(best)
 }
 return result
}
