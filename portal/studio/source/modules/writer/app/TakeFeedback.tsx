'use client'
import {useRef,useState} from 'react'
import type * as Y from 'yjs'
import {Camera,ImagePlus,Star,ThumbsUp,ThumbsDown,Minus,CircleX} from 'lucide-react'
import {attachFiles,imageAccept} from './VisualDetails'
import {imagesFor} from './visualAssets'
import {ImageThumb} from './ImageViewer'
import {TakeTags} from './TakeTags'
import {shotTypes} from './shotTypes'
import {shotLabel} from './coverageLedger'
import {ratings,type Take} from './coverageData'

const symbols={Best:Star,Good:ThumbsUp,Okay:Minus,Bad:ThumbsDown,'No good':CircleX}
export function TakeFeedback({doc,id,take,readOnly}:{doc:Y.Doc;id:string;take:Take;readOnly:boolean}){
  const camera=useRef<HTMLInputElement>(null),upload=useRef<HTMLInputElement>(null)
  const [status,say]=useState(''),owner='Take:'+id
  async function attach(files:File[]){if(!files.length||readOnly)return
    const result=await attachFiles(doc,owner,files)
    say(result.failed.length?'Could not attach '+result.failed.join(', '):'')
  }
  const setupKey=JSON.stringify([take.get('sceneId'),take.get('language'),Number(shotLabel(take))])
  const setups=doc.getMap<string>('shotSetups'),setup=String(take.get('camera')??setups.get(setupKey)??'')
  return <div className="take-feedback">
    <div className="take-shot-description"><select aria-label="Shot type" value={setup} disabled={readOnly} onChange={e=>take.set('camera',e.target.value)}><option value="">Shot type</option>{shotTypes.map(([name])=><option key={name}>{name}</option>)}</select><input aria-label="Take description" placeholder={setup==='Close-up'?'of whom or what?':'Subject or description…'} readOnly={readOnly} value={String(take.get('description')||'')} onChange={e=>take.set('description',e.target.value)} onBlur={e=>{
      const text=e.target.value.trim(),match=/^(close[- ]?up|cu|wide|medium|tracking|handheld|trk|hh|w|m)(?:\s+of)?(?:\s+|$)(.*)$/i.exec(text)
      if(!match||readOnly)return
      const normalized=match[1].toLowerCase().replace(/[- ]/g,''),kind=shotTypes.find(pair=>pair.some(v=>v.toLowerCase().replace(/[- ]/g,'')===normalized))
      if(kind)doc.transact(()=>{take.set('camera',kind[0]);take.set('description',match[2])})
    }}/></div>
    <textarea aria-label="Take notes" placeholder="Take notes…" readOnly={readOnly} value={String(take.get('note')||'')} onChange={e=>take.set('note',e.target.value)}/>

    <div className="take-ratings" role="group" aria-label="Take rating">{ratings.filter(r=>r!=='Unrated').map(r=>{const Icon=symbols[r];return <button type="button" key={r} data-rating={r} title={r} aria-label={r} disabled={readOnly} aria-pressed={take.get('rating')===r} onClick={()=>take.set('rating',take.get('rating')===r?'Unrated':r)}><Icon size={14}/><span>{r}</span></button>})}</div>

    <div className="take-photos">{imagesFor(doc,owner).map(img=><ImageThumb key={img.id} image={img} label={'Continuity photo · '+img.name} allowFeedback={false}/>)}{!readOnly&&<><button type="button" aria-label="Camera" title="Take continuity photo" onClick={()=>camera.current?.click()}><Camera size={16}/></button><button type="button" aria-label="Upload continuity photos" title="Upload continuity photos" onClick={()=>upload.current?.click()}><ImagePlus size={16}/></button>{[camera,upload].map((ref,i)=><input hidden key={i} ref={ref} type="file" accept={i?imageAccept:'image/*'} capture={i?undefined:'environment'} multiple={!!i} onChange={e=>{void attach([...e.target.files||[]]);e.target.value=''}}/>)}</>}</div>
    <TakeTags {...{doc,id,readOnly}}/> {status&&<small role="status">{status}</small>}
  </div>
}
