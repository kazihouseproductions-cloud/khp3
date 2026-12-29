'use client'
import {useCallback,useContext,useEffect,useRef,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from 'react'
import type * as Y from 'yjs'
import {AlignLeft,AlignCenter,AlignRight,Bold,Italic,Type,Captions,Heart,ThumbsUp,ThumbsDown} from 'lucide-react'
import {createPortal} from 'react-dom'
import './boardCardFeedback.css'
import {PeopleTextarea} from './PeopleTextarea'
import {itemTokens,suggestedItems} from './itemHashtags'
import {linkMessagePhoto,messagePhotoRefs} from './messageArtwork'
import {PhotoFeedbackButton} from './ImageViewer'
import {editorOrigin} from './model'
import {WriterContext} from './RevisionSwitch'
import {readImageCaption,readImageTitle,writeImageCaption,writeImageTitle,type ImageRef} from './visualAssets'
import {dreamReferenceText,renameDreamReference,writeDreamCaption} from './dreamReferences'
import './artCaption.css'

export type ArtFormat={align:'left'|'center'|'right';size:number;bold:boolean;italic:boolean}
const standard:ArtFormat={align:'left',size:14,bold:false,italic:false}
const formats=(doc:Y.Doc)=>doc.getMap<ArtFormat>('artTextStyles')
export const artFormat=(doc:Y.Doc,id:string)=>({...standard,...formats(doc).get(id)})
export function textStyle(format:ArtFormat):CSSProperties{
  return {textAlign:format.align,fontSize:format.size,fontWeight:format.bold?650:400,fontStyle:format.italic?'italic':'normal'}
}
export const artTextStyle=(doc:Y.Doc,id:string)=>textStyle(artFormat(doc,id))
export function saveArtFormat(doc:Y.Doc,id:string,value:ArtFormat){
  if(Object.keys(standard).every(key=>value[key as keyof ArtFormat]===standard[key as keyof ArtFormat]))formats(doc).delete(id)
  else formats(doc).set(id,value)
}
export function ArtFormatting({value,change}:{value:ArtFormat;change:(next:ArtFormat)=>void}){
  const alignIcons={left:AlignLeft,center:AlignCenter,right:AlignRight}
  return <div className="art-text-format" role="group" aria-label="Text formatting">
    {(['left','center','right'] as const).map(align=>{const Icon=alignIcons[align];return <button type="button" key={align} title={'Align '+align} aria-label={'Align '+align} aria-pressed={value.align===align} onClick={()=>change({...value,align})}><Icon size={14}/></button>})}
    <button type="button" title="Bold" aria-label="Bold text" aria-pressed={value.bold} onClick={()=>change({...value,bold:!value.bold})}><Bold size={13}/></button>
    <button type="button" title="Italic" aria-label="Italic text" aria-pressed={value.italic} onClick={()=>change({...value,italic:!value.italic})}><Italic size={13}/></button>
    <select aria-label="Text size" value={value.size} onChange={e=>change({...value,size:Number(e.target.value)})}>{[12,14,16,18,22,26].map(n=><option key={n} value={n}>{n}</option>)}</select>
  </div>
}
// Read straight from the shared document. Navigating away does not leave a pending draft to flush.
export function useArtworkValue<T>(doc:Y.Doc,read:()=>T){
  const subscribe=useCallback((notify:()=>void)=>{doc.on('update',notify);return ()=>{doc.off('update',notify)}},[doc])
  return useSyncExternalStore(subscribe,read,read)
}
type TitleProps={doc:Y.Doc;image:ImageRef;fallback:string;readOnly:boolean;dream?:boolean;wasDragged?:()=>boolean}
export function ArtTitle({doc,image,fallback,readOnly,dream,wasDragged}:TitleProps){
  const [editing,edit]=useState(false)
  const saved=useArtworkValue(doc,()=>dream?dreamReferenceText(doc,image.id,'name'):readImageTitle(doc,image.id))
  const title=saved?.trim()||fallback
  if(readOnly)return <span className="art-title">{title}</span>
  if(!editing)return <button type="button" className="art-title" title="Edit image title" aria-label={'Edit image title: '+title} onClick={e=>{if(!e.detail||!wasDragged?.())edit(true)}}>{title}</button>
  return <input className="art-title-input" aria-label="Image title" value={saved??fallback} placeholder={fallback} autoFocus maxLength={160}
    onFocus={e=>e.currentTarget.select()} onChange={e=>dream?renameDreamReference(doc,image.id,e.currentTarget.value):writeImageTitle(doc,image,e.currentTarget.value)} onBlur={()=>edit(false)}
    onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.stopPropagation();edit(false)}}}/>
}
export function ArtReaction({doc,imageId,name,readOnly}:{doc:Y.Doc;imageId:string;name:string;readOnly:boolean}){
  const writer=useContext(WriterContext),reactions=doc.getMap<string>('artReactions')
  const key=JSON.stringify([imageId,writer.id]),types=doc.getMap<string>('artReactionKinds')
  const button=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null)
  const [at,show]=useState<{left:number;top:number}|null>(null)
  const tally=useArtworkValue(doc,()=>{
    const counts=[0,0,0]
    for(const [entry,target] of reactions)if(target===imageId){const kind=types.get(entry);counts[kind==='up'?1:kind==='down'?2:0]++}
    return counts.join(',')
  }).split(',').map(Number)
  const mine=useArtworkValue(doc,()=>reactions.has(key)?types.get(key)||'heart':'')
  const choices=[{id:'heart',label:'Heart',Icon:Heart},{id:'up',label:'Thumbs up',Icon:ThumbsUp},{id:'down',label:'Thumbs down',Icon:ThumbsDown}]
  const total=tally.reduce((a,b)=>a+b,0)
  const {Icon}=choices.find(c=>c.id===mine)||choices[tally.indexOf(Math.max(...tally))]
  useEffect(()=>{
    if(!at)return
    const close=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node)&&!button.current?.contains(e.target as Node))show(null)}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){show(null);button.current?.focus()}}
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape)}
  },[at])
  if(readOnly&&!total)return null
  return <><button ref={button} type="button" className="art-like board-hover-action" aria-label={'Reactions to '+name} title="Reactions" aria-expanded={!!at} aria-pressed={!!mine}
    onClick={()=>{const r=button.current!.getBoundingClientRect();show(at?null:{left:Math.max(4,Math.min(r.left,window.innerWidth-140)),top:Math.max(4,r.top-40)})}}>
    <Icon size={13} fill={mine==='heart'?'currentColor':'none'}/>{total>0&&<span>{total}</span>}</button>
    {at&&createPortal(<div className="reaction-options" ref={menu} role="group" aria-label="Reactions" style={at} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
      {choices.map(({id,label,Icon},i)=><button key={id} type="button" aria-label={label} title={label} aria-pressed={mine===id} disabled={readOnly} onClick={()=>{
        doc.transact(()=>{if(mine===id){reactions.delete(key);types.delete(key)}else{reactions.set(key,imageId);types.set(key,id)}},editorOrigin)
        show(null);button.current?.focus()
      }}><Icon size={15}/>{tally[i]>0&&<span>{tally[i]}</span>}</button>)}
    </div>,document.body)}</>
}
export function BoardImageText({doc,image,fallback,readOnly,dream,wasDragged,children,pictureFeedback=true,linkItems=false}:TitleProps&{children?:ReactNode;pictureFeedback?:boolean;linkItems?:boolean}){
  return <ArtCaption doc={doc} imageId={image.id} readOnly={readOnly} dream={dream} wasDragged={wasDragged} linkItems={linkItems} heading={add=>
    <div className="art-meta board-title-row"><ArtTitle doc={doc} image={image} fallback={fallback} readOnly={readOnly} dream={dream} wasDragged={wasDragged}/>
      <div className="board-title-actions photo-card-actions" data-board-control="">{add}{pictureFeedback&&<PhotoFeedbackButton doc={doc} image={image} readOnly={readOnly}/>}{children}</div>
    </div>}/>
}
export function ArtCaption({doc,imageId,readOnly,dream,wasDragged,heading,linkItems=false}:{linkItems?:boolean;doc:Y.Doc;imageId:string;readOnly:boolean;dream?:boolean;wasDragged?:()=>boolean;heading?:(add:ReactNode)=>ReactNode}){
  const [editing,edit]=useState(false),[showFormat,format]=useState(false)
  const body=useArtworkValue(doc,()=>dream?dreamReferenceText(doc,imageId,'caption'):readImageCaption(doc,imageId))
  const style=useArtworkValue(doc,()=>formats(doc).get(imageId)||standard)
  const me=useContext(WriterContext)
  const change=(value:string)=>dream?writeDreamCaption(doc,imageId,value):writeImageCaption(doc,imageId,value)
  function close(){
    if(linkItems&&!readOnly){
      const refs=messagePhotoRefs(doc,imageId)
      for(const {id} of itemTokens(doc,body,refs))if(id&&!refs.some(ref=>ref.kind==='asset'&&ref.id===id))linkMessagePhoto(doc,imageId,{kind:'asset',id},me)
    }
    edit(false);format(false)
  }
  const add=!readOnly&&!body&&!editing&&<button type="button" className="board-caption-add board-hover-action" title="Add caption" aria-label="Add caption" onClick={()=>edit(true)}><Captions size={14}/></button>
  const top=heading?.(add)
  if(editing&&!readOnly)return <>{top}<div className="art-caption-editor" onBlur={e=>{
    if(!e.currentTarget.contains(e.relatedTarget as Node|null))close()
  }} onKeyDown={e=>{
    if(!e.nativeEvent.isComposing&&(e.key==='Escape'||(e.key==='Enter'&&(!e.shiftKey||e.metaKey||e.ctrlKey)))){e.preventDefault();e.stopPropagation();close()}
  }}>
    <div className="art-caption-line">{linkItems?<PeopleTextarea autoFocus style={textStyle(style)} people={[]} label="Image caption" placeholder="Caption or #item" value={body} items={body.includes('#')?suggestedItems(doc):undefined}
      onItem={item=>linkMessagePhoto(doc,imageId,{kind:'asset',id:item.id},me)} change={change} submit={close}/>:<textarea key={imageId} autoFocus rows={1} aria-label="Image caption" placeholder="Add caption…" value={body} style={textStyle(style)}
      onChange={e=>change(e.currentTarget.value)}/>}
      <button type="button" className="art-format-toggle" aria-label="Caption formatting" title="Caption formatting" aria-expanded={showFormat} onClick={()=>format(v=>!v)}><Type size={14}/></button>
    </div>
    {showFormat&&<ArtFormatting value={style} change={next=>doc.transact(()=>saveArtFormat(doc,imageId,next),editorOrigin)}/>}
  </div></>
  if(readOnly)return <>{top}{body&&<p className="art-caption-value" style={textStyle(style)}>{body}</p>}</>
  if(heading&&!body)return top

  return <>{top}<button className="art-caption-value" data-empty={!body} type="button" aria-label={body?'Edit caption':'Add caption'} title={body?'Edit caption':'Add caption'}
    style={textStyle(style)} onClick={e=>{if(!e.detail||!wasDragged?.())edit(true)}}>{body||'Add caption…'}</button></>
}

export function ArtworkTextFields({doc,image,readOnly}:{doc:Y.Doc;image:ImageRef;readOnly:boolean}){
  const caption=useArtworkValue(doc,()=>readImageCaption(doc,image.id))
  return <div className="variation-text-fields">
    <div><span>Name</span><ArtTitle doc={doc} image={image} fallback={image.name} readOnly={readOnly}/></div>
    {(!readOnly||caption)&&<div><span>Caption</span><ArtCaption doc={doc} imageId={image.id} readOnly={readOnly}/></div>}
  </div>
}
