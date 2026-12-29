import type {FeedbackSelection, FeedbackSide} from './feedback'
import {inkRect} from './paperSelection'

type Placement = {id:string; place:FeedbackSelection|null}
export type FeedbackBand = {top:number;bottom:number;left:number;right:number}

// Hover previews float; only pinned threads and active composers reserve card space.
export function feedbackObstacles(rail:HTMLElement) {
  const selector=rail.dataset.mode==='bubbles'?'.margin-pin,.margin-note[data-active=true] .margin-popover:not([hidden])':'.margin-pin,.margin-popover:not([hidden]),.margin-empty'
  return rail.querySelectorAll<HTMLElement>(selector)
}

export function feedbackBands(rail:HTMLElement, assembly:HTMLElement):FeedbackBand[] {
  const origin=assembly.getBoundingClientRect()
  return [...feedbackObstacles(rail)].flatMap(el=>{
    const r=el.getBoundingClientRect()
    return r.width && r.height ? [{left:r.left-origin.left,right:r.right-origin.left,top:r.top-origin.top,bottom:r.bottom-origin.top}] : []
  })
}

export function layoutFeedback(rail:HTMLElement,side:FeedbackSide,items:Placement[]) {
  const assembly=rail.parentElement, paper=assembly?.querySelector<HTMLElement>('.sp-paper-host')
  if(!assembly || !paper)return
  const sheet=paper.querySelector<HTMLElement>('.sp-sheet')
  if(!sheet)return
  const origin=assembly.getBoundingClientRect(), edge=sheet.getBoundingClientRect()
  const left=side==='left'?edge.left-origin.left-rail.offsetWidth-5:edge.right-origin.left+5
  rail.style.left=Math.round(left)+'px'
  const fields=new Map(Array.from(paper.querySelectorAll<HTMLElement>('[data-block]'),el=>[el.dataset.block,el]))
  const places=new Map(items.map(item=>[item.id,item.place]))
  const notes=[...rail.querySelectorAll<HTMLElement>(':scope > [data-note]')].map((node,i)=>{
    const place=places.get(node.dataset.note||''),el=place && fields.get(place.blockId)
    const line=el && place?.start!==undefined ? inkRect(el,place.start,Math.min(place.start+1,el.textContent?.length||0))[0] : undefined
    return {node,i,y:el?Math.max(0,(line || el.getBoundingClientRect()).top-origin.top):12}
  }).sort((a,b)=>a.y-b.y || a.i-b.i)
  const bubbles=rail.dataset.mode==='bubbles',canvas=assembly.closest('.canvas')?.getBoundingClientRect()
  let bottom=0
  for(const {node,y} of notes){
    const top=Math.round(Math.max(y,bottom))
    node.style.top=top+'px'
    const panel=node.querySelector<HTMLElement>('.margin-popover')
    if(panel && bubbles && !panel.hidden){
      // A left-side bubble can open wider than its reserved gutter. All of the
      // panel must remain reachable from the canvas' leftmost scroll position.
      const normal=side==='left'?left+rail.offsetWidth-panel.offsetWidth:left
      let target=Math.max(1,normal)
      const pinX=edge[side]
      if(canvas && pinX>=canvas.left-5 && pinX<=canvas.right+5){
        const start=canvas.left-origin.left+3,end=canvas.right-origin.left-panel.offsetWidth-3
        target=Math.max(start,Math.min(normal,end))
      }
      panel.style.setProperty('--fb-panel-shift',Math.round(target-normal)+'px')
      const above=!!canvas && origin.top+top+34+panel.offsetHeight>canvas.bottom && origin.top+top-canvas.top>panel.offsetHeight+4
      panel.dataset.above=String(above)
    }
    const end=bubbles ? Math.max(30,node.offsetHeight) : node.offsetHeight
    bottom=top+end+7
  }
  assembly.style.setProperty('--feedback-content-height',Math.ceil(bottom)+'px')
  const bands=feedbackBands(rail,assembly)
  const signature=JSON.stringify([side,bands.map(b=>Object.values(b).map(Math.round))])
  if(rail.dataset.bands!==signature){
    rail.dataset.bands=signature
    rail.dispatchEvent(new CustomEvent('cutroom-feedback-layout',{bubbles:true,detail:{side,bands}}))
  }
}
