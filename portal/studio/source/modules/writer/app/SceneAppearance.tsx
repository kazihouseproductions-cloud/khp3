'use client'
import {useEffect,useId,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,ArrowRight} from 'lucide-react'
import type * as Y from 'yjs'
import {canonicalElementText} from './catalog'
import {screenplayLayout,type Entry,type SceneSpan} from './sceneLayout'
import {visualInventory} from './visualAssets'
import {appearanceScene,assetPassageRanges,excerptBounds,firstAppearanceBlock,passagePieces,sceneEntries} from './assetPassages'
import './assetDetails.css'

export {assetPassageRanges} from './assetPassages'
type PassageProps={doc:Y.Doc;assetKey?:string;blockId:string;text:string;type?:string;short?:boolean}
export function AssetPassage({doc,assetKey,blockId,text,type='',short=false}:PassageProps){
  let ranges=assetPassageRanges(doc,assetKey,blockId,text)
  const display=canonicalElementText(type,text)
  // Imported headings can change length when INTERIOR or whitespace is normalized.
  if(display!==text&&ranges.length){
    let next=0
    ranges=ranges.flatMap(range=>{
      const name=text.slice(range.start,range.end).toUpperCase().trim().replace(/\s+/g,' ')
      const at=name?display.indexOf(name,next):-1
      if(at<0)return []
      next=at+name.length
      return [{start:at,end:next}]
    })
  }
  const {start,end}=short?excerptBounds(display,ranges):{start:0,end:display.length}
  return <>{start>0?'…':''}{passagePieces(display,ranges,start,end).map((piece,i)=>piece.marked?<mark className="appearance-mention" key={i}>{piece.text}</mark>:piece.text)}{end<display.length?'…':''}</>
}
function passage(doc:Y.Doc,entry:Entry,assetKey?:string,short=false){
  return <AssetPassage doc={doc} blockId={entry.id} assetKey={assetKey} text={entry.text.toString()} type={entry.type} short={short}/>
}
function excerpt(doc:Y.Doc,scene:SceneSpan,assetKey?:string){
  const entries=sceneEntries(scene).filter(entry=>entry.type!=='Scene Heading'&&entry.text.toString().trim())
  const uses=assetKey?visualInventory(doc).items.get(assetKey)?.uses:undefined
  const hits=new Set(uses?.filter(use=>use.sceneId===scene.id&&use.end!==undefined).map(use=>use.blockId))
  const at=entries.findIndex(entry=>hits.has(entry.id))
  if(at<0)return entries.slice(0,2)
  if(entries[at].type==='Character')return entries.slice(at,at+3)
  // Keep the speaker beside the selected spoken line when there is room.
  if(at>0&&entries[at].type==='Dialogue'&&entries[at-1].type==='Character')return entries.slice(at-1,at+1)
  return entries.slice(at,at+2)
}

export type AppearanceOpen=(sceneId:string,assetKey?:string)=>void
type AppearanceProps={doc:Y.Doc;sceneId:string;assetKey?:string;onOpen:AppearanceOpen;compact?:boolean;purpose?:'open'|'preview';destination?:'left'|'right';selected?:boolean;onPreview?:(sceneId:string)=>void}
export function SceneAppearance({doc,sceneId,assetKey,onOpen,compact=false,purpose='open',destination,selected,onPreview}:AppearanceProps){
  const scene=appearanceScene(doc,sceneId),trigger=useRef<HTMLButtonElement>(null),tip=useId()
  const [position,setPosition]=useState<{left:number;top:number;above:boolean}|null>(null)
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  function hide(){clearTimeout(timer.current);setPosition(null)}
  function preview(){
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>{
      const rect=trigger.current?.getBoundingClientRect();if(!rect)return
      const width=Math.min(320,window.innerWidth-16)
      const above=window.innerHeight-rect.bottom<180&&rect.top>window.innerHeight-rect.bottom
      setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),top:above?rect.top-6:rect.bottom+6,above})
      onPreview?.(sceneId)
    },160)
  }
  useEffect(()=>()=>clearTimeout(timer.current),[])
  useEffect(()=>{
    if(!position)return
    window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide)
    return()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}
  },[position])
  if(!scene)return null
  const heading=canonicalElementText('Scene Heading',scene.heading)||'UNTITLED SCENE'
  const number=scene.number||String(screenplayLayout(doc).scenes.indexOf(scene)+1)
  const first=scene.rows[0]
  const headingEntry=first&&'entry' in first?first.entry:undefined
  const Arrow=destination==='left'?ArrowLeft:ArrowRight
  return <><button ref={trigger} type="button" className={'scene-appearance'+(compact?' compact':'')} aria-pressed={selected} aria-label={(purpose==='preview'?'Preview scene ':'Open scene ')+number+' · '+heading+(destination?' in '+destination+' script pane':'')}
    aria-describedby={position?tip:undefined} onMouseEnter={preview} onMouseLeave={hide} onFocus={preview} onBlur={hide}
    onKeyDown={e=>{if(e.key==='Escape')hide()}}
    onClick={e=>{e.stopPropagation();hide();onOpen(sceneId,assetKey)}}>
    <span>{number}</span>{destination&&<Arrow className="appearance-direction" aria-hidden size={12}/>}
    {!compact&&<span className="appearance-heading">{heading}</span>}
  </button>{position&&createPortal(<div className="scene-appearance-tip" role="tooltip" id={tip} style={{top:position.top,left:position.left,transform:position.above?'translateY(-100%)':undefined}}>
    <header><span>{number}</span>{headingEntry?passage(doc,headingEntry,assetKey):heading}</header>
    {excerpt(doc,scene,assetKey).map(entry=><p key={entry.id}>{passage(doc,entry,assetKey,true)}</p>)}
  </div>,document.body)}</>
}

export function ScenePassagePreview({doc,sceneId,assetKey}:{doc:Y.Doc;sceneId:string;assetKey?:string}){
  const scene=appearanceScene(doc,sceneId),host=useRef<HTMLDivElement>(null)
  const first=firstAppearanceBlock(doc,assetKey,sceneId)
  useEffect(()=>{
    const box=host.current
    if(!box)return
    const target=Array.from(box.querySelectorAll<HTMLElement>('[data-passage-block]')).find(el=>el.dataset.passageBlock===first)
    box.scrollTop=0
    const mention=target?.querySelector('.appearance-mention')||target
    if(mention&&first!==sceneId)box.scrollTop=Math.max(0,mention.getBoundingClientRect().top-box.getBoundingClientRect().top-22)
  },[sceneId,first,assetKey])
  function render(entry:Entry){return <p key={entry.id} data-element={entry.type} data-passage-block={entry.id}>{passage(doc,entry,assetKey)}</p>}
  if(!scene)return null
  return <div ref={host} className="asset-fixed-preview" tabIndex={0} aria-label="Scene text">
    {scene.rows.map(row=>'entry' in row?render(row.entry):<div className="appearance-dual" key={row.key}>{row.columns.map((col,i)=><div key={i}>{col.map(render)}</div>)}</div>)}
  </div>
}
