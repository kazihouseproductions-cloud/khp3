export type CardRect={id:string;x:number;y:number;w:number;h:number}
export type MarginObstacle={y:number;bottom:number;start?:number;extent:number;owner?:string}
export type Guide={axis:'x'|'y';at:number;from:number;to:number}
const gap=6

// Compute temporary translations on top of the saved layout. A pushed card can
// push its neighbors, while overlapping stacks keep their original overlap.
export function feedbackOffsets(cards:CardRect[],obstacles:MarginObstacle[]){
  const offsets=new Map<string,number>(),placed:CardRect[]=[]
  if(!obstacles.length)return offsets
  const bands=[...obstacles].sort((a,b)=>(a.start??0)-(b.start??0))
  for(const card of [...cards].sort((a,b)=>a.x-b.x)){
    let x=card.x
    for(const prior of placed){
      const shift=offsets.get(prior.id)||0
      if(!shift||prior.y+prior.h<=card.y||card.y+card.h<=prior.y)continue
      x=Math.max(x,prior.x+shift+Math.min(card.x-prior.x,prior.w+gap))
    }
    for(const obstacle of bands){
      if(card.id===obstacle.owner||card.y+card.h<=obstacle.y-gap||card.y>=obstacle.bottom+gap)continue
      if(x+card.w>(obstacle.start??0)-gap&&x<obstacle.extent+gap)x=obstacle.extent+gap
    }
    if(x!==card.x)offsets.set(card.id,x-card.x)
    placed.push(card)
  }
  return offsets
}
export function snapBoardMove(moving:CardRect[],others:CardRect[],dx:number,dy:number){
  const guides:Guide[]=[]
  function snap(axis:'x'|'y'){
    const horizontal=axis==='x',main=horizontal?dx:dy,cross=horizontal?dy:dx
    const size=horizontal?'w':'h',perp=horizontal?'y':'x',span=horizontal?'h':'w'
    let best=6,offset=0,guide:Guide|undefined
    for(const a of moving)for(const b of others){
      const from=a[perp]+cross,to=from+a[span]
      if(to<b[perp]-50||from>b[perp]+b[span]+50)continue
      for(const aligned of [b[axis],b[axis]+b[size]/2,b[axis]+b[size]]){
        for(const edge of [a[axis],a[axis]+a[size]/2,a[axis]+a[size]]){
          const shift=aligned-(edge+main)
          if(Math.abs(shift)<best){
            best=Math.abs(shift);offset=shift
            guide={axis,at:aligned,from:Math.min(from,b[perp]),to:Math.max(to,b[perp]+b[span])}
          }
        }
      }
    }
    if(guide)guides.push(guide)
    return main+offset
  }
  return {x:snap('x'),y:snap('y'),guides}
}
type SnapAxis={delta:number;cross:number;guide:Guide}
export type SnapLatch={x?:SnapAxis;y?:SnapAxis}
// A capture at six pixels releases at nine, so a small reversal at its edge
// cannot alternate between snapped and free positions on successive frames.
export function stableBoardSnap(moving:CardRect[],others:CardRect[],dx:number,dy:number,latched:SnapLatch){
  const candidate=snapBoardMove(moving,others,dx,dy),guides:Guide[]=[]
  function axis(name:'x'|'y'){
    const raw=name==='x'?dx:dy,cross=name==='x'?dy:dx,prior=latched[name]
    if(prior&&Math.abs(raw-prior.delta)<=9&&Math.abs(cross-prior.cross)<=32){
      guides.push(prior.guide);return prior.delta
    }
    const guide=candidate.guides.find(g=>g.axis===name)
    if(guide){latched[name]={delta:candidate[name],cross,guide};guides.push(guide)}
    else delete latched[name]
    return candidate[name]
  }
  return {x:axis('x'),y:axis('y'),guides}
}
export type Arrange='row'|'column'|'edge'|'top'
export function arrangeCards(cards:CardRect[],mode:Arrange){
  const points=new Map<string,{x:number;y:number}>()
  if(!cards.length)return points
  const left=Math.min(...cards.map(c=>c.x)),top=Math.min(...cards.map(c=>c.y))
  let x=left,y=top
  for(const c of [...cards].sort((a,b)=>mode==='column'?a.y-b.y||a.x-b.x:a.x-b.x||a.y-b.y)){
    points.set(c.id,{x:mode==='top'?c.x:x,y:mode==='edge'?c.y:y})
    if(mode==='row')x+=c.w+12
    if(mode==='column')y+=c.h+12
  }
  return points
}
