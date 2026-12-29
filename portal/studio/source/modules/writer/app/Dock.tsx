'use client'
import {useLayoutEffect,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {ArrowLeft,ArrowRight,PanelLeftClose,PanelRightClose,PanelLeftOpen,PanelRightOpen} from 'lucide-react'
import {InspectorReturn} from './InspectorReturn'
import Paper,{type PaperHandle} from './Paper'
import {screenplayLayout} from './sceneLayout'
import {alignScreenplayBlock} from './sceneNavigation'
import type {Tagger} from './tagger'
import type {TagVisibility} from './scriptTags'
import {makePopup,popupAssets,type PassagePopup} from './PassageActions'
import type {Revision} from './revisions'
import './dock.css'

export function permitted62(k){
 const tabs=parent.qStudio?.positionTabs
 if(!tabs||k==='Navigator')return true
 const keys={Team:'production',Tasks:'production',Inspector:'production',SceneFlow:'flow/view',Storyboard:'flow/story',Script:'write',Images:'mood','Asset details':'production',Production:'production',Departments:'departments',Documents:'documents','Scene cards':'outline','Beat board':'mood','Mood board':'mood',Review:'review',Threads:'review',Takes:'coverage',Translation:'languages','Other screenplay':'documents'}
 return tabs.includes(keys[k]?.includes('/')?keys[k]:'writer/'+keys[k])
}
export const windowKinds=['Navigator','Team','Tasks','Inspector','SceneFlow','Storyboard','Script','Images','Asset details','Production','Departments','Documents','Scene cards','Beat board','Mood board','Review','Threads','Takes','Translation','Other screenplay'] as const
export const windowLabel=(kind:string)=>kind==='Beat board'?'Step board':kind==='Mood board'?'Moodboard':kind==='Threads'?'Messages':kind==='Production'?'Departments':kind==='Departments'?'Breakdown':kind
export type WindowKind=typeof windowKinds[number]
export type Side='left'|'right'
export type WindowState={kind:WindowKind;listId?:string;threadId?:string;scene?:string;asset?:string;imageId?:string;locationEdit?:number;sceneRequest?:number;documentId?:string;fromAsset?:string}
export function WindowControl({side,open,kind,toggle,choose,back}:{back?:()=>void;side:Side;open:boolean;kind:WindowKind;toggle:()=>void;choose:(kind:WindowKind)=>void}){
  const Icon=side==='left'?(open?PanelLeftClose:PanelLeftOpen):(open?PanelRightClose:PanelRightOpen)
  const label=side==='left'?'Left':'Right'
  return <div className={'window-control '+side}><button type="button" aria-label={(open?'Collapse ':'Open ')+side+' window'} aria-expanded={open} title={(open?'Collapse ':'Open ')+side+' window'} onClick={toggle}><Icon size={16}/></button>{open&&back&&<InspectorReturn className="window-back" label={'Go back in '+side+' window'} back={back} showText/>}<select aria-label={label+' window content'} value={kind} onChange={e=>choose(e.target.value as WindowKind)}>{windowKinds.filter(permitted62).map(k=><option key={k} value={k}>{windowLabel(k)}</option>)}</select></div>
}
export function WindowDivider({side,width,resize}:{side:Side;width:number;resize:(n:number)=>void}){
  const gesture=useRef<{start:number;w:number}|null>(null)
  const dir=side==='left'?1:-1
  return <div role="separator" aria-label={'Resize '+side+' window'} title="Drag to resize" aria-valuenow={width} tabIndex={0} aria-orientation="vertical" className={'window-divider '+side}
    onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);gesture.current={start:e.clientX,w:width}}}
    onPointerMove={e=>{if(gesture.current)resize(gesture.current.w+dir*(e.clientX-gesture.current.start))}}
    onPointerUp={()=>gesture.current=null} onPointerCancel={()=>gesture.current=null}
    onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(width+(e.key==='ArrowRight'?1:-1)*dir*12)}}}/>
}

export function DockScript({doc,side,scene,sceneRequest,fromAsset,back,readOnly,promote,reading,undo,revision,highlightProps=false,showTags=highlightProps,tagger,spelling=true,onSceneInfo,onOpenAsset,onPassageMenu}:{showTags?:TagVisibility;tagger?:Tagger;highlightProps?:boolean;spelling?:boolean;onSceneInfo?:(id:string)=>void;onOpenAsset?:(key:string,scene?:string)=>void;side?:Side;onPassageMenu?:(popup:PassagePopup)=>void;doc:Y.Doc;scene?:string;sceneRequest?:number;documentId?:string;fromAsset?:string;back?:()=>void;readOnly:boolean;promote:(id:string,assetKey?:string)=>void;reading:boolean;undo:Y.UndoManager|null;revision?:Revision}){
  const {scenes,sceneFor}=screenplayLayout(doc),ref=useRef<PaperHandle>(null),host=useRef<HTMLDivElement>(null)
  const [active,setActive]=useState(scene||scenes[0]?.id||'')
  const selectedScene=sceneFor.get(active)||sceneFor.get(scene||'')||scenes[0]?.id||''
  const CenterArrow=side==='left'?ArrowRight:ArrowLeft
  function go(id:string){setActive(id);alignScreenplayBlock(host.current?.querySelector<HTMLElement>('.canvas'),id)}
  useLayoutEffect(()=>{
    if(!scene)return
    const frame=requestAnimationFrame(()=>go(scene))
    return()=>cancelAnimationFrame(frame)
  },[doc,scene,sceneRequest,fromAsset])
  return <div className="dock-script" ref={host}><div className="dock-fields">{back&&<button type="button" onClick={back}>Back to item</button>}<select aria-label="Preview scene" value={selectedScene} onChange={e=>go(e.target.value)}>{scenes.map((s,i)=><option value={s.id} key={s.id}>{s.number||i+1} · {s.heading}</option>)}</select><button type="button" title="Open scene in center" aria-label="Open scene in center" onClick={()=>promote(selectedScene,fromAsset)}><CenterArrow size={14} aria-hidden/>Center</button></div>
    <div className="canvas" onContextMenu={e=>{
      if(e.shiftKey||!onPassageMenu)return
      const el=(e.target as Element).closest<HTMLElement>('.sp-editable[data-block]')
      if(!el)return
      const popup=makePopup(doc,'actions',e.clientX,e.clientY,{el,x:e.clientX,y:e.clientY})
      if(!popup||readOnly&&!popupAssets(doc,popup).length)return
      e.preventDefault();onPassageMenu({...popup,focusAfterCorrection:(id,at)=>ref.current?.focusBlock(id,at)})
    }} onClick={e=>{const id=(e.target as Element).closest<HTMLElement>('[data-block]')?.dataset.block;if(id&&window.getSelection()?.isCollapsed&&(!fromAsset&&reading||e.detail===2))promote(id,fromAsset)}}>
      <Paper ref={ref} doc={doc} appearanceAssetKey={fromAsset} appearanceSceneId={sceneFor.get(active)||scene} showTags={showTags} tagger={tagger} onSceneInfo={onSceneInfo} onOpenAsset={onOpenAsset} typewriter={false} spelling={spelling} undoManager={undo} onNote={()=>{}} activeId={active} onActive={setActive} readOnly={readOnly||reading} zoom={100} showNumbers navigationNumbers={!!fromAsset} guessSpeaker feedbackVisible={false} imageLinks revision={revision}/>
    </div></div>
}

