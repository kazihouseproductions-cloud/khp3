'use client'
import {Crop,Maximize} from 'lucide-react'
import {useLayoutEffect,useSyncExternalStore} from 'react'

const key='cutroom.picturePreviewFit',changeEvent='cutroom:picture-preview-fit'
type Fit='contain'|'cover'
let fallback:Fit='contain'
function read():Fit{
  try{return localStorage.getItem(key)==='cover'?'cover':'contain'}catch{return fallback}
}
function subscribe(update:()=>void){
  window.addEventListener('storage',update);window.addEventListener(changeEvent,update)
  return ()=>{window.removeEventListener('storage',update);window.removeEventListener(changeEvent,update)}
}
export function PictureFitControl({compact=false}:{compact?:boolean}={}){
  const fit=useSyncExternalStore(subscribe,read,()=>'contain' as Fit)
  useLayoutEffect(()=>{document.documentElement.dataset.pictureFit=fit},[fit])
  function choose(next:Fit){
    fallback=next
    try{localStorage.setItem(key,next)}catch{}
    window.dispatchEvent(new Event(changeEvent))
  }
  if(compact){
    const Icon=fit==='cover'?Crop:Maximize
    return <button type="button" className="picture-fit-icon" aria-label="Crop list pictures to fit" aria-pressed={fit==='cover'} title={fit==='cover'?'Fit whole list pictures':'Crop list pictures to fit'} onClick={()=>choose(fit==='cover'?'contain':'cover')}><Icon size={14} aria-hidden/></button>
  }
  return <select className="picture-fit-control" aria-label="Picture framing" title="Picture framing" value={fit} onChange={e=>choose(e.currentTarget.value==='cover'?'cover':'contain')}>
    <option value="contain">Fit image</option><option value="cover">Crop to fit</option></select>
}
