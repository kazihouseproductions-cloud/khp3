'use client'
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ChevronDown} from 'lucide-react'
import type * as Y from 'yjs'
import {editorOrigin} from './model'
import {messageAssetId,messageAssetKey} from './messageReferenceData'
import {linkedMessageRefs} from './itemHashtags'
import {discussionImageId} from './artFeedbackData'
import {messagePhotoRefs} from './messageArtwork'
import {imagesFor} from './visualAssets'
import {writableDiscussion} from './threadActors'
import type {BoardThread} from './threadBoardData'

type Source='direct'|'links'|'artwork'
const sources:Record<Source,string>={direct:'Direct messages',links:'Hashtags and item links',artwork:'Artwork'}
const all=Object.keys(sources) as Source[]
const fields=(doc:Y.Doc)=>doc.getMap<Source[]>('itemDiscussionSources')
const allowed=(value:unknown):value is Source=>typeof value==='string'&&Object.hasOwn(sources,value)
export function useItemDiscussionSources(doc:Y.Doc,key:string,readOnly:boolean){
  const store=fields(doc),id=key?messageAssetId(doc,key):''
  const subscribe=useCallback((notify:()=>void)=>{
    const update=(event:Y.YMapEvent<Source[]>)=>{if(event.keysChanged.has(id))notify()}
    store.observe(update);return()=>store.unobserve(update)
  },[store,id])
  const snapshot=useCallback(()=>store.get(id)||all,[store,id])
  const saved=useSyncExternalStore(subscribe,snapshot,snapshot)
  const [preview,locally]=useState<{id:string;selected:Source[]}|null>(null)
  const selected=readOnly&&preview?.id===id?preview.selected:saved
  function toggle(value:Source){
    const checked=new Set<Source>((readOnly?selected:snapshot()).filter(allowed))
    if(checked.has(value))checked.delete(value);else checked.add(value)
    const next=all.filter(v=>checked.has(v))
    if(readOnly||!writableDiscussion(doc)){locally({id,selected:next});return}
    doc.transact(()=>{if(next.length===all.length)store.delete(id);else store.set(id,next)},editorOrigin)
  }
  return {selected,toggle}
}
export function filterItemThreads(doc:Y.Doc,key:string,rows:BoardThread[],selected:Source[]){
  if(!key||all.every(source=>selected.includes(source)))return rows
  if(!selected.length)return []
  const images=new Set(imagesFor(doc,key).map(image=>image.id))
  function photo(id:string){
    return images.has(discussionImageId(doc,id))||messagePhotoRefs(doc,id).some(ref=>ref.kind==='asset'&&messageAssetKey(doc,ref.id)===key)
  }
  return rows.filter(thread=>{
    if(selected.includes('direct')&&thread.kind==='asset'&&thread.assetKey===key)return true
    if(selected.includes('artwork')&&thread.imageId&&(thread.assetKey===key||photo(thread.imageId)))return true
    for(const message of [thread.root,...thread.replies]){
      const refs=linkedMessageRefs(doc,message.id,message.body)
      if(selected.includes('links')&&refs.some(ref=>ref.kind==='asset'&&messageAssetKey(doc,ref.id)===key))return true
      if(selected.includes('artwork')&&(message.images.some(file=>photo(file.sourceImageId||file.id))||refs.some(ref=>ref.kind==='image'&&photo(ref.id))))return true
    }
    return false
  })
}
export function ItemDiscussionSources({selected,toggle}:{selected:Source[];toggle:(value:Source)=>void}){
  const menu=useRef<HTMLDetailsElement>(null),[open,show]=useState(false)
  useEffect(()=>{
    if(!open)return
    const outside=(e:PointerEvent)=>{if(menu.current&&!menu.current.contains(e.target as Node))menu.current.open=false}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&menu.current){e.stopPropagation();menu.current.open=false;menu.current.querySelector('summary')?.focus()}}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
  },[open])
  return <details className="item-discussion-sources" ref={menu} onToggle={e=>show(e.currentTarget.open)}>
    <summary aria-label="Discussion sources">☷{selected.length!==all.length&&<small>{selected.length}/{all.length}</small>}<ChevronDown size={12}/></summary>
    <div role="group" aria-label="Included discussion sources">{all.map(source=><label key={source}>
      <input type="checkbox" checked={selected.includes(source)} onChange={()=>toggle(source)}/>{sources[source]}
    </label>)}</div>
  </details>
}
