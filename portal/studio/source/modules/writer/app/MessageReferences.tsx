'use client'
import {useCallback,useEffect,useId,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import type * as Y from 'yjs'
import {Bookmark,FileText,Image as Picture,Link2,Search,X} from 'lucide-react'
import {ArtworkBindingHandle} from './ArtworkBindingHandle'
import {linkMessagePhoto,messagePhotoRefs} from './messageArtwork'
import {messageAssetId,messageAssetKey} from './messageReferenceData'
import {discussionImage} from './threadBoardData'
import {currentArtworkRanges,tagForArtworkRange} from './artworkTargets'
import {bindArtwork} from './artworkBindings'
import {screenplayLayout} from './sceneLayout'
import {MessagePictureCover} from './MessagePictureCover'
import {writableDiscussion} from './threadActors'
import type {Writer} from './revisions'
import {discussionImageId} from './artFeedbackData'
import {FramedPhoto} from './PhotoPresentation'
import {pictureIsSaved,pictureUserId,savedPictureIds,setPictureSaved,type MessageRef,type PictureUser} from './messageReferenceData'
import {referenceOptions,referenceRevision,resolveMessageRef,type ReferenceOption} from './messageReferenceIndex'
import './messageReferences.css'
export type {MessageRef} from './messageReferenceData'

const kinds=[
  {kind:'image',title:'Images',singular:'Image',Icon:Picture},
  {kind:'passage',title:'Script passages',singular:'Passage',Icon:FileText},
  {kind:'asset',title:'Production items',singular:'Production item',Icon:Link2},
] as const
function useReferenceUpdates(doc:Y.Doc){
  const listen=useCallback((notify:()=>void)=>{
    const update=(tx:Y.Transaction)=>{if(tx.changed.size)notify()}
    doc.on('afterTransaction',update);return ()=>doc.off('afterTransaction',update)
  },[doc])
  const snapshot=useCallback(()=>referenceRevision(doc),[doc])
  return useSyncExternalStore(listen,snapshot,snapshot)
}
type Navigation={onItem?:(assetKey:string)=>void;onPassage?:(blockId:string)=>void;onImage?:(imageId:string)=>void}
function follow(row:ReferenceOption|undefined,nav:Navigation){
  if(!row)return
  if(row.ref.kind==='asset')nav.onItem?.(row.target)
  if(row.ref.kind==='passage')nav.onPassage?.(row.target)
  if(row.ref.kind==='image')nav.onImage?.(row.target)
}
const display=(value:string)=>value.replace(/\s+/g,' ').trim()
export function ReferencePicker({doc,onPick,close,initialQuery='',initialKind,excludeImage}:{doc:Y.Doc;onPick:(ref:MessageRef)=>void;close:()=>void;initialQuery?:string;initialKind?:MessageRef['kind'];excludeImage?:string}){
  const revision=useReferenceUpdates(doc),labelId=useId(),search=useRef<HTMLInputElement>(null),results=useRef<HTMLDivElement>(null)
  const [kind,setKind]=useState<MessageRef['kind']>(()=>initialKind||(referenceOptions(doc,'image').length?'image':referenceOptions(doc,'passage').length?'passage':'asset'))
  const [query,setQuery]=useState(initialQuery),[limit,setLimit]=useState(36)
  const rows=useMemo(()=>referenceOptions(doc,kind).filter(row=>row.ref.kind!=='image'||row.ref.id!==excludeImage),[doc,kind,revision,excludeImage])
  const matches=useMemo(()=>{
    const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
    if(!words.length)return rows
    return rows.filter(row=>{const text=display(row.label+' '+row.context).toLocaleLowerCase();return words.every(word=>text.includes(word))})
  },[rows,query])
  useEffect(()=>{
    const opener=document.activeElement instanceof HTMLElement?document.activeElement:null
    const panel=search.current?.closest('.msg-ref-picker')
    search.current?.focus({preventScroll:true})
    return ()=>{
      if(opener?.isConnected&&(document.activeElement===document.body||panel?.contains(document.activeElement))){
        opener.focus({preventScroll:true})
      }
    }
  },[])
  function choose(row:ReferenceOption){onPick(row.ref);close()}
  return <section className="msg-ref-picker" role="dialog" aria-labelledby={labelId} onKeyDown={e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
  }}>
    <header><h3 id={labelId}>Link a reference</h3><button type="button" title="Close" aria-label="Close reference picker" onClick={close}><X size={15}/></button></header>
    <div className="msg-ref-kinds" role="group" aria-label="Reference type">{kinds.map(k=><button type="button" key={k.kind} aria-pressed={kind===k.kind} onClick={()=>{setKind(k.kind);setLimit(36);results.current?.scrollTo?.({top:0})}}>{k.title}</button>)}</div>
    <label className="msg-ref-search"><Search size={15}/><input ref={search} type="search" aria-label="Search references" value={query} placeholder={'Search '+kinds.find(k=>k.kind===kind)!.title.toLocaleLowerCase()} onChange={e=>{setQuery(e.target.value);setLimit(36)}} onKeyDown={e=>{
      if(e.key==='ArrowDown'){e.preventDefault();results.current?.querySelector<HTMLButtonElement>('button')?.focus()}
      if(e.key==='Enter'&&!e.nativeEvent.isComposing&&matches.length){e.preventDefault();choose(matches[0])}
    }}/></label>
    <div className="msg-ref-results" ref={results} aria-label={kinds.find(k=>k.kind===kind)!.title}>
      {matches.slice(0,limit).map(row=><button key={row.ref.id} type="button" className="msg-ref-result" onClick={()=>choose(row)}>
        {row.image&&<FramedPhoto doc={doc} image={row.image} alt="" loading="lazy" fit="cover"/>}
        <span><strong>{display(row.label)}</strong>{row.context&&<small>{row.context}</small>}</span>
      </button>)}
      {!matches.length&&<p>{query.trim()?'No matching references.':'No '+kinds.find(k=>k.kind===kind)!.title.toLocaleLowerCase()+' in this project.'}</p>}
      {matches.length>limit&&<button type="button" className="msg-ref-more" onClick={()=>setLimit(n=>n+36)}>Show more</button>}
    </div>
  </section>
}
export function MessageRefChips({doc,refs,onItem,onPassage,onImage,onRemove}:{doc:Y.Doc;refs:readonly MessageRef[];onRemove?:(ref:MessageRef)=>void}&Navigation){
  useReferenceUpdates(doc)
  if(!refs.length)return null
  return <div className="msg-ref-chips" aria-label="Linked references">{refs.map(ref=>{
    const row=resolveMessageRef(doc,ref),type=kinds.find(k=>k.kind===ref.kind)
    if(!type)return null
    const title=row?display(row.label):type.singular+' unavailable',Icon=type.Icon
    const navigable=row&&(ref.kind==='asset'?onItem:ref.kind==='image'?onImage:onPassage)
    return <span key={JSON.stringify([ref.kind,ref.id])} className="msg-ref-chip">
      <button type="button" disabled={!navigable} title={row?[title,row.context].filter(Boolean).join(' · '):title}
        aria-label={row?'Open '+type.singular.toLocaleLowerCase()+': '+title:title} onClick={()=>follow(row,{onItem,onPassage,onImage})}>
        {row?.image?<FramedPhoto doc={doc} image={row.image} alt="" loading="lazy" fit="cover"/>:<Icon size={13}/>}<span>{title}</span>
      </button>
      {onRemove&&<button type="button" className="msg-ref-forget" aria-label={'Remove reference: '+title} onClick={()=>onRemove(ref)}><X size={12}/></button>}
    </span>
  })}</div>
}
export function MessageImageLinks({doc,imageId,me,readOnly,onItem,onPassage,onImage}:{doc:Y.Doc;imageId:string;me:Writer;readOnly:boolean}&Navigation){
  useReferenceUpdates(doc)
  const [open,show]=useState(false),[error,report]=useState('')
  const id=discussionImageId(doc,imageId),image=discussionImage(doc,id)
  const refs=messagePhotoRefs(doc,id)
  if(!image)return null
  const writable=!readOnly&&writableDiscussion(doc,me)
  function link(ref:MessageRef){
    const ok=linkMessagePhoto(doc,id,ref,me)
    report(ok?'':'This picture or reference is unavailable.')
    return ok
  }
  return <div className="message-picture-links" onClick={e=>e.stopPropagation()}>
    <div className="message-picture-labels">
      {refs.map(ref=><span key={JSON.stringify(ref)} className="message-picture-reference"><MessageRefChips doc={doc} refs={[ref]} onItem={onItem} onPassage={onPassage} onImage={onImage}/>
        {ref.kind==='asset'&&<MessagePictureCover doc={doc} imageId={id} owner={messageAssetKey(doc,ref.id)} readOnly={!writable}/>}</span>)}
      {writable&&<ArtworkBindingHandle doc={doc} image={image} messageLink={{
        search:()=>{show(!open);report('')},item:key=>link({kind:'asset',id:messageAssetId(doc,key)}),
        passage:anchors=>{
          const spans=currentArtworkRanges(doc,anchors),item=tagForArtworkRange(doc,spans)
          if(!spans.length)return false
          if(item&&link({kind:'asset',id:messageAssetId(doc,item.key)}))bindArtwork(doc,id,item.key,screenplayLayout(doc).sceneFor.get(spans[0].blockId)||'',anchors)
          return spans.map(span=>link({kind:'passage',id:span.blockId})).every(Boolean)
        }
      }}/>}
    </div>
    {writable&&open&&<ReferencePicker doc={doc} initialKind="asset" excludeImage={id} onPick={link} close={()=>show(false)}/>}
    {error&&<small role="status">{error}</small>}
  </div>
}
type BookmarkProps={doc:Y.Doc;me:PictureUser;readOnly:boolean}
export function SavePicture({doc,me,imageId,readOnly}:{imageId:string}&BookmarkProps){
  const canonical=discussionImageId(doc,imageId),user=pictureUserId(me),map=doc.getMap('savedMessagePictures')
  const listen=useCallback((notify:()=>void)=>{map.observe(notify);return ()=>map.unobserve(notify)},[map])
  const snapshot=useCallback(()=>pictureIsSaved(doc,user,canonical),[doc,user,canonical])
  const saved=useSyncExternalStore(listen,snapshot,snapshot)
  const label=saved?'Remove from saved images':'Save image'
  if(!imageId||!user)return null
  return <button type="button" className="msg-save-picture" disabled={readOnly} title={label} aria-label={label} aria-pressed={saved}
    onClick={e=>{e.stopPropagation();setPictureSaved(doc,me,canonical,!saved,readOnly)}}>
    <Bookmark size={15} fill={saved?'currentColor':'none'}/><span>{saved?'Saved':'Save'}</span>
  </button>
}
export function SavedPictures({doc,me,readOnly,onImage}:BookmarkProps&{onImage:(imageId:string)=>void}){
  useReferenceUpdates(doc)
  const ids=savedPictureIds(doc,me)
  return <section className="msg-saved-pictures" aria-label="Saved images">
    {!ids.length&&<p>Save an image from its viewer to find it here.</p>}
    <div className="msg-saved-grid">{ids.map(id=>{
      const row=resolveMessageRef(doc,{kind:'image',id})
      return <figure key={id}>
        <button type="button" className="msg-saved-open" disabled={!row} onClick={()=>{if(row)onImage(row.target)}} aria-label={row?'Open saved image: '+row.label:'Image unavailable'}>
          {row?.image?<FramedPhoto doc={doc} image={row.image} alt="" fit="cover" loading="lazy"/>:<Picture size={25}/>}
          <span>{row?.label||'Image unavailable'}</span>
        </button>
        {!readOnly&&<button type="button" className="msg-saved-remove" title="Remove from saved images" aria-label={'Remove '+(row?.label||'unavailable image')+' from saved images'} onClick={()=>setPictureSaved(doc,me,id,false,readOnly)}><Bookmark size={14} fill="currentColor"/></button>}
      </figure>
    })}</div>
  </section>
}
