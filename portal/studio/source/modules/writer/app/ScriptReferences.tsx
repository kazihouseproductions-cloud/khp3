'use client'
import {FramedPhoto} from './PhotoPresentation'
import {boardDragType,readBoardDrag} from './projectBoardDrag'
import {captureArtworkRanges,currentArtworkRanges,linkArtworkToItem,linkArtworkToPassage} from './artworkTargets'
import {scriptMarginArtwork,marginArtworkAnchors} from './scriptMarginArtwork'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import * as Y from 'yjs'
import {anchorText,assetsOf,setPresence,taggedPropId,type AssetAnchor} from './assets'
import {activeDepartments,departmentName} from './departments'
import {addTag,departmentRemoved} from './catalog'
import {orderedBlocks} from './model'
import {atPoint,wordAt,selectedTargets,resolvePassages} from './PassageActions'
import {inkRect} from './paperSelection'
import {attachFiles} from './VisualDetails'
import {inBoardRow} from './boardGesture'
import {artworkById,assetKey,assetsAt,imagesByOwner,imagesFor,namedKey,sceneKey,visualInventory,type ImageRef} from './visualAssets'
import {BoardSurface,positionKey,type BoardImage,type Box,type MarginGeometry,type ArtFeedbackMode} from './MoodBoard'
import {screenplayLayout} from './sceneLayout'
import {bindArtwork,boundArtworkAt} from './artworkBindings'
import {feedbackObstacles} from './feedbackLayout'

export const referenceModes=['Hover only','Thumbnails','Full board','Off'] as const
export type ReferenceMode=typeof referenceModes[number]
type DropChoice={scene:string;anchor?:NonNullable<ReturnType<typeof anchorText>>;files:File[];imageId?:string;passage?:AssetAnchor[];label:string;category:string}
type Props={actionsHost?:HTMLElement|null;undoManager?:Y.UndoManager|null;noteRequest?:number;side?:'left'|'right';feedbackMode?:ArtFeedbackMode;author:string;doc:Y.Doc;mode:ReferenceMode;readOnly:boolean;active:string;notify:(s:string)=>void;onShowImages?:()=>void}
function pointerHit(doc:Y.Doc,el:HTMLElement,x:number,y:number){
  const index=atPoint(el,x,y),block=el.dataset.block
  if(index===undefined||!block)return
  // Caret APIs snap to the nearest character even in the surrounding blank margin.
  const length=el.textContent?.length||0,near=[index,index-1].filter(n=>n>=0&&n<length)
  for(const n of near){
    if(!inkRect(el,n,n+1).some(r=>x>=r.left-1 && x<=r.right+1 && y>=r.top && y<=r.bottom))continue
    const hits=assetsAt(doc,block,n);if(hits.length)return {hits,at:n}
  }
}

export default function ScriptReferences({doc,author,mode,actionsHost,undoManager,side='right',feedbackMode='bubbles',noteRequest=0,readOnly,active,notify,onShowImages}:Props){
  const rail=useRef<HTMLElement>(null),[choice,choose]=useState<DropChoice|null>(null)
  const [hover,showHover]=useState<{ref:ImageRef;name:string;x:number;y:number}|null>(null)
  const [dragging,markDrag]=useState(false),[saving,setSaving]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const handledNote=useRef(noteRequest)
  const boardMode=mode==='Thumbnails'||mode==='Full board'
  const {scenes,sceneFor}=screenplayLayout(doc)
  const [geometry,setGeometry]=useState<MarginGeometry>({blocks:new Map(),scenes:new Map()})
  const pins=doc.getMap<string>('referencePins'),anchors=marginArtworkAnchors(doc)
  const cards=boardMode?scriptMarginArtwork(doc):[]
  const wanted=useRef(new Set<string>())
  wanted.current=new Set(cards.map(i=>i.passage?.blockId||i.anchor||i.scene))
  const passages=useRef(new Map<string,BoardImage[]>())
  const byBlock=new Map<string,BoardImage[]>()
  for(const card of cards)if(card.passage){
    const id=card.passage.blockId,list=byBlock.get(id)||[];list.push(card);byBlock.set(id,list)
  }
  passages.current=byBlock
  const measureKey=JSON.stringify([Array.from(wanted.current).sort(),cards.filter(i=>i.passage).map(i=>[i.ref.id,i.passage])])
  const activeScene=sceneFor.get(active)||scenes[0]?.id||''
  async function add(target:string|(()=>string),files:File[],scene:string,placement?:{x:number;y:number},block?:string,passage?:AssetAnchor){
    const ids:string[]=[]
    setSaving(true)
    try{
      let owner=typeof target==='string'?target:''
      const {count,failed}=await attachFiles(doc,()=>{
        if(latest.current.readOnly||latest.current.doc!==doc)throw Error('The artwork destination changed.')
        if(!owner && typeof target==='function')owner=target()
        if(!pins.has(owner))pins.set(owner,scene)
        return owner
      },files,(id)=>{
        if(passage)anchors.set(id,{scene,block:passage.blockId,binding:bindArtwork(doc,id,owner,scene,[passage])})
        else anchors.set(id,{scene,...(block?{block}:{})})
        if(placement)doc.getMap<Box>('artBoardPositions').set(positionKey(scene,id),{...inBoardRow(placement,ids.length,228,22),w:228})
        ids.push(id)
      })
      if(count&&placement&&!boardMode)onShowImages?.()
      notify(failed.length?(count?count+' added. ':'')+'Could not read '+failed.join(', ')+'. Choose JPEG, PNG or WebP.':count+' reference'+(count===1?'':'s')+' attached.')
    }catch(error){notify(error instanceof Error?error.message:'Could not attach the reference.')}finally{setSaving(false)}
    return ids
  }
  const latest=useRef({doc,mode,side,readOnly,active,notify,add})
  latest.current={doc,mode,side,readOnly,active,notify,add}
  useEffect(()=>{
    const canvas=rail.current?.closest<HTMLElement>('.canvas')
    if(!canvas)return
    let timer:ReturnType<typeof setTimeout>|undefined,last='',depth=0
    function clear(){clearTimeout(timer);last='';showHover(null)}
    function move(e:PointerEvent){
      const {doc,mode}=latest.current
      if(mode==='Off'||!imagesByOwner(doc).size||e.buttons||e.pointerType==='touch'){clear();return}
      const el=(e.target as Element).closest<HTMLElement>('.sp-editable[data-block]')
      if(!el){clear();return}
      const hit=pointerHit(doc,el,e.clientX,e.clientY)
      const link=hit&&boundArtworkAt(doc,el.dataset.block!,hit.at)
      const picked=link?visualInventory(doc).items.get(link.owner):hit?.hits.find(a=>imagesFor(doc,a.key).length)
      const ref=link?artworkById(doc).get(link.imageId):picked&&imagesFor(doc,picked.key)[0]
      if(!ref||!picked){if(last)clear();return}
      const hoverKey=JSON.stringify([picked.key,ref.id])
      if(last===hoverKey)return
      clear();last=hoverKey
      const x=Math.max(8,Math.min(window.innerWidth-190,e.clientX+12)),y=e.clientY+166<window.innerHeight?e.clientY+20:Math.max(5,e.clientY-155)
      timer=setTimeout(()=>showHover({ref,name:picked.name,x,y}),320)
    }
    const overFeedback=(e:DragEvent)=>e.target instanceof Element&&!!e.target.closest('.page-comments,[data-feedback-drop]')
    const linkField=(e:DragEvent)=>e.target instanceof Element?e.target.closest<HTMLElement>('.sp-editable[data-block]'):null
    function over(e:DragEvent){
      if(overFeedback(e)||!e.dataTransfer)return
      if(!e.dataTransfer.types.includes('Files')&&!(e.dataTransfer.types.includes(boardDragType)&&linkField(e)))return
      e.preventDefault();e.dataTransfer.dropEffect=latest.current.readOnly?'none':'copy'
    }
    function enter(e:DragEvent){if(overFeedback(e))return;if(e.dataTransfer?.types.includes('Files')&&!latest.current.readOnly){depth++;markDrag(true);clear()}}
    function leave(){depth=Math.max(0,depth-1);if(!depth)markDrag(false)}
    function drop(e:DragEvent){
      depth=0;markDrag(false)
      if(overFeedback(e)||!e.dataTransfer)return
      const {doc,active,readOnly,notify,add}=latest.current
      if(e.dataTransfer.types.includes(boardDragType)){
        const field=linkField(e)
        if(!field)return
        e.preventDefault();e.stopPropagation();clear()
        const link=readBoardDrag(e.dataTransfer,doc)
        if(readOnly||!link?.imageId||!artworkById(doc).has(link.imageId))return
        const passage=captureArtworkRanges(doc,selectedTargets(doc,{el:field,x:e.clientX,y:e.clientY},true))
        const scene=screenplayLayout(doc).sceneFor.get(field.dataset.block||'')
        if(!scene||!passage.length)return
        try{
          if(linkArtworkToPassage(doc,link.imageId,passage))notify('Artwork linked.')
          else choose({scene,files:[],imageId:link.imageId,passage,label:currentArtworkRanges(doc,passage).map(s=>s.text).join(' ').slice(0,120),category:departmentRemoved(doc,'Props')?'Scene':'Props'})
        }catch(error){notify(error instanceof Error?error.message:'Could not link this image.')}
        return
      }
      if(!e.dataTransfer.types.includes('Files'))return
      e.preventDefault();e.stopPropagation();clear()
      if(readOnly)return
      const files=Array.from(e.dataTransfer.files);if(!files.length)return
      const target=e.target as Element,el=target.closest<HTMLElement>('.sp-editable[data-block]')
      const layout=screenplayLayout(doc)
      const page=target.closest('.sp-sheet')
      const prior=page&&Array.from(page.querySelectorAll<HTMLElement>('[data-block]')).filter(el=>el.getBoundingClientRect().top<=e.clientY).at(-1)
      const paper=rail.current?.parentElement?.querySelector('.sp-paper-host')
      const fields=Array.from(paper?.querySelectorAll<HTMLElement>('[data-block]')||[])
      const margin=(rail.current?.querySelector('.script-art-surface')||rail.current)?.getBoundingClientRect()
      const dropLane=target.closest<HTMLElement>('.art-drop-lane')
      const leftSide=latest.current.side==='left'
      const onMargin=!!margin&&!page&&(rail.current?.contains(target)||(leftSide?e.clientX<=margin.right+2:e.clientX>=margin.left-2))
      const nearby=onMargin?fields.filter(f=>f.getBoundingClientRect().top<=e.clientY).at(-1):undefined
      const bid=el?.dataset.block||nearby?.dataset.block||prior?.dataset.block||page?.querySelector<HTMLElement>('[data-block]')?.dataset.block||active
      const scene=target.closest<HTMLElement>('[data-board-scene]')?.dataset.boardScene||layout.sceneFor.get(bid)||layout.scenes[0]?.id
      if(!scene){notify('Add a scene heading before attaching artwork.');return}
      const explicit=target.closest<HTMLElement>('[data-reference-key]')?.dataset.referenceKey
      if(explicit){void add(explicit,files,scene);return}
      const block=el && orderedBlocks(doc).find(b=>b.get('id')===bid)
      if(!el||!block){
        const origin=fields.find(f=>f.dataset.block===scene)?.getBoundingClientRect().top
        const onPaper=!!page&&!el
        const boundary=onPaper?page.getBoundingClientRect():dropLane?.getBoundingClientRect()||margin
        const edge=boundary&&(onPaper?(leftSide?boundary.left:boundary.right):(leftSide?boundary.right:boundary.left))
        const x=edge==null?0:leftSide?edge-e.clientX:e.clientX-edge
        const at=(onMargin||onPaper)&&boundary?{x:Math.round(x>0&&latest.current.mode==='Thumbnails'?x/.2:x),y:Math.round(e.clientY-(origin??boundary.top))}:undefined
        void add(sceneKey(scene),files,scene,at);return
      }
      const point={el,x:e.clientX,y:e.clientY},at=atPoint(el,point.x,point.y)
      const selected=selectedTargets(doc,point).find(t=>t.blockId===bid && t.start<t.end)
      const existing=pointerHit(doc,el,point.x,point.y)?.hits||[]
      const match=selected?existing.find(a=>a.uses.some(u=>u.blockId===bid&&u.start===selected.start&&u.end===selected.end)):existing[0]
      const word=selected || (at!==undefined?wordAt(block.get('text').toString(),at):undefined)
      const anchor=word && anchorText(block,word.start,word.end)
      if(match){void add(match.key,files,scene,undefined,bid,anchor);return}
      if(!anchor){void add(sceneKey(scene),files,scene);return}
      choose({scene,files,anchor,label:anchor.quote,category:departmentRemoved(doc,'Props')?'Scene':'Props'})
    }
    canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerleave',clear);canvas.addEventListener('pointerdown',clear);canvas.addEventListener('scroll',clear);canvas.addEventListener('dragenter',enter);canvas.addEventListener('dragleave',leave);canvas.addEventListener('dragover',over);canvas.addEventListener('drop',drop,true)
    return()=>{clearTimeout(timer);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerleave',clear);canvas.removeEventListener('pointerdown',clear);canvas.removeEventListener('scroll',clear);canvas.removeEventListener('dragenter',enter);canvas.removeEventListener('dragleave',leave);canvas.removeEventListener('dragover',over);canvas.removeEventListener('drop',drop,true)}
  },[doc])
  useEffect(()=>{if(mode==='Off')showHover(null)},[mode])
  useEffect(()=>{if(choice && !dialog.current?.open)dialog.current?.showModal()},[!!choice])
  useLayoutEffect(()=>{
    const margin=rail.current,assembly=margin?.parentElement,paper=assembly?.querySelector('.sp-paper-host')
    if(!margin||!assembly||!paper||!boardMode)return
    let frame=0
    function measure(){
      const sheet=paper!.querySelector('.sp-sheet')?.getBoundingClientRect(),railBox=margin!.getBoundingClientRect()
      const origin=railBox.top,blocks=new Map<string,number>(),sceneStarts=new Map<string,number>()
      for(const field of paper!.querySelectorAll<HTMLElement>('[data-block]')){
        const id=field.dataset.block!
        if(field.dataset.element!=='Scene Heading'&&!wanted.current.has(id))continue
        const y=Math.max(0,Math.round(field.getBoundingClientRect().top-origin))
        blocks.set(id,y);if(field.dataset.element==='Scene Heading')sceneStarts.set(id,y)
        for(const card of passages.current.get(id)||[]){
          const range=card.passage!,rect=inkRect(field,range.start,Math.min(range.end,range.start+1))[0]
          blocks.set('artlink:'+card.ref.id,rect?Math.max(0,Math.round(rect.top-origin)):y)
        }
      }
      const left=side==='left',edge=sheet?(left?sheet.left:sheet.right):(left?railBox.right:railBox.left)
      const inset=Math.round(left?railBox.right-edge:edge-railBox.left)
      const obstacles:NonNullable<MarginGeometry['obstacles']>=[]
      const comments=assembly!.querySelector<HTMLElement>('.page-comments')
      for(const el of comments?feedbackObstacles(comments):[]){
        const r=el.getBoundingClientRect(),extent=Math.round(left?edge-r.left:r.right-edge),start=Math.floor(left?edge-r.right:r.left-edge)
        if(r.width&&r.height)obstacles.push({y:Math.round(r.top-origin),bottom:Math.ceil(r.bottom-origin),start,extent})
      }
      const paperWidth=Math.round(sheet?.width||0)
      setGeometry(prev=>prev.side===side&&prev.inset===inset&&prev.paperWidth===paperWidth&&prev.obstacles?.length===obstacles.length&&
        obstacles.every((r,i)=>{const old=prev.obstacles![i];return old.y===r.y&&old.bottom===r.bottom&&old.start===r.start&&old.extent===r.extent})&&
        prev.blocks.size===blocks.size&&prev.scenes.size===sceneStarts.size&&[...blocks].every(([k,y])=>prev.blocks.get(k)===y)&&
        [...sceneStarts.keys()].every(k=>prev.scenes.has(k))?prev:{blocks,scenes:sceneStarts,side,inset,obstacles,paperWidth})
    }
    function changed(){cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)}
    const watch=new ResizeObserver(changed),mutations=new MutationObserver(changed)
    watch.observe(paper);watch.observe(margin);watch.observe(assembly)
    mutations.observe(paper,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','data-element']})
    mutations.observe(assembly,{childList:true,attributes:true,attributeFilter:['data-art-side','data-feedback-side','data-feedback-mode']})
    assembly.addEventListener('cutroom-feedback-layout',changed)
    measure()
    return()=>{watch.disconnect();mutations.disconnect();assembly.removeEventListener('cutroom-feedback-layout',changed);cancelAnimationFrame(frame)}
  },[doc,boardMode,measureKey,side])
  async function confirm(){
    if(!choice||readOnly)return
    const {files,anchor,scene,label}=choice
    const category=activeDepartments(doc).includes(choice.category)?choice.category:'Scene'
    choose(null)
    if(choice.imageId&&choice.passage){
      try{
        if(category==='Scene')linkArtworkToItem(doc,choice.imageId,sceneKey(scene),scene)
        else linkArtworkToPassage(doc,choice.imageId,choice.passage,{category,label})
        notify('Artwork linked.')
      }catch(error){notify(error instanceof Error?error.message:'Could not link this image.')}
      return
    }
    await add(()=>{
      if(category==='Scene'||!anchor)return sceneKey(scene)
      const hit=resolvePassages(doc,[anchor])[0]
      if(!hit||hit.text.toString().slice(hit.start,hit.end)!==anchor.quote||assetsOf(doc).byBlock.get(hit.blockId)!==scene)throw Error('The passage changed. Drop the image again.')
      if(category==='Props'){
        const id=taggedPropId(doc,scene,label,anchor)
        if(!id)throw Error('The prop could not be tagged. Drop the image again.')
        return assetKey('Props',id)
      }
      if(category==='Cast')setPresence(doc,scene,label,true)
      else addTag(doc,scene,category,label,hit.blockId)
      return namedKey(category,label)
    },files,scene,undefined,anchor?.blockId,category==='Scene'?undefined:anchor)
  }
  return <aside ref={rail} className="visual-margin continuous-art-margin" data-side={side} data-mode={mode} data-visible={boardMode} aria-label="Script references">
    {boardMode&&<BoardSurface doc={doc} actionsHost={actionsHost} undoManager={undoManager} scene={activeScene} author={author} readOnly={readOnly} compact={mode==='Thumbnails'} images={cards} onPasteImages={(files,atScene,at,owner)=>add(owner||sceneKey(atScene),files,atScene,at)} margin={geometry} feedbackMode={feedbackMode} noteRequest={noteRequest!==handledNote.current?noteRequest:0} onNoteOpened={()=>{handledNote.current=noteRequest}}/>}
    {dragging&&!boardMode&&<div className="art-drop-lane" aria-label="Drop in script margin"><span>Drop in margin</span></div>}
    {(dragging||saving)&&<div className="ref-drop-status" role="status">{saving?'Adding reference…':'Drop on a tag or in the script margin'}</div>}
    {hover && mode!=='Off' && createPortal(<div className="ref-hover" role="tooltip" style={{left:hover.x,top:hover.y}}><FramedPhoto doc={doc} image={hover.ref} alt=""/><strong>{hover.name}</strong><small>{hover.ref.stage}</small></div>,document.body)}
    {choice && <dialog className="ref-dialog ref-drop-dialog" ref={dialog} onCancel={()=>choose(null)} aria-label="Attach reference"><header><h2>Attach reference</h2></header><form onSubmit={e=>{e.preventDefault();void confirm()}}><p>{choice.label}</p><fieldset style={{display:'flex',flexWrap:'wrap',gap:5,border:0}}><legend>Attach to</legend>{[...activeDepartments(doc),'Scene'].map(c=><button key={c} type="button" aria-pressed={choice.category===c} style={choice.category===c?{background:'#286c60',color:'white'}:{}} onClick={()=>choose({...choice,category:c})}>{c==='Scene'?'Scene artwork':departmentName(doc,c)}</button>)}</fieldset><div><button type="button" onClick={()=>choose(null)}>Cancel</button><button autoFocus>Attach</button></div></form></dialog>}
  </aside>
}

