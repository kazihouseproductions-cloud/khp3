'use client'
import {useLayoutEffect,useRef,type ReactNode} from 'react'
import {ImageThumb} from './ImageViewer'
import {packBreakdown} from './packBreakdown'
import {sceneCardHeading} from './scenePresentation'
import type {ImageRef} from './visualAssets'
import type {SceneSpan} from './sceneLayout'

type Props={cardWidth:number;scene:SceneSpan;number:string|number;selected:boolean;cover?:ImageRef;categoryIds:string[];children:ReactNode;inspect:()=>void;manuscript?:ReactNode;asList?:boolean;favorScript?:boolean}
export function PackedDepartmentScene({cardWidth,scene,number,selected,cover,categoryIds,children,inspect,manuscript,asList}:Props){
  const grid=useRef<HTMLDivElement>(null),sections=JSON.stringify(categoryIds)
  useLayoutEffect(()=>{
    const host=grid.current
    if(!host||asList||typeof ResizeObserver==='undefined')return
    const cards=Array.from(host.children) as HTMLElement[]
    const pack=()=>{if(!host.clientWidth)return
      host.dataset.arranged='true'
      const positions=packBreakdown(host.clientWidth,cards.map(c=>({width:c.offsetWidth,height:c.offsetHeight})))
      cards.forEach((card,i)=>{card.style.left=positions[i].x+'px';card.style.top=positions[i].y+'px'})
      host.style.height=Math.max(0,...positions.map(p=>p.y+p.height))+'px'
    }
    const watch=new ResizeObserver(pack);watch.observe(host);cards.forEach(c=>watch.observe(c));pack()
    return ()=>{watch.disconnect();delete host.dataset.arranged;host.style.removeProperty('height');cards.forEach(c=>{c.style.removeProperty('top');c.style.removeProperty('left')})}
  },[sections,asList,cardWidth])
  const heading=sceneCardHeading(scene.heading)
  const coverImage=cover&&<div className="packed-scene-cover"><ImageThumb image={cover} label={'View scene '+number+' cover'}/></div>
  const content=<div ref={grid} className="packed-departments" data-list={asList||undefined}>{children}</div>
  if(manuscript)return <section className="breakdown-script-scene" data-dept-scene={scene.id} data-selected={selected||undefined} aria-label={'Scene '+number+' · '+heading.title}>
    <div className="breakdown-manuscript-column">{manuscript}</div>
    <aside contentEditable={false} data-board-ui="" className="breakdown-cards-column" aria-label={'Cards for scene '+number}>
      <div className="breakdown-card-space">{coverImage}{content}</div>
    </aside>
  </section>
  return <section className="packed-scene" data-dept-scene={scene.id} data-selected={selected||undefined} aria-label={'Scene '+number+' · '+heading.title}>
    <header>
      {coverImage}
      <h3><button type="button" onClick={inspect} aria-label={'Inspect scene '+number+' · '+heading.title}>
        <span className="packed-scene-number">{number}</span><span>{heading.title}{heading.time&&<small>{heading.time}</small>}</span>
      </button></h3>
    </header>{content}
  </section>
}
