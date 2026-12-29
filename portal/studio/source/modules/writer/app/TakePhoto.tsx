import {Camera} from 'lucide-react'
import {imagesFor} from './visualAssets'
import {attachFiles} from './VisualDetails'
import {useState} from 'react'

export function TakePhoto({doc,id,readOnly}){
 const owner='Take:'+id,photo=imagesFor(doc,owner)[0]
 const [error,say]=useState('')
 return <label className="cvPhoto" title="Add continuity photo">
  {photo?<img src={photo.src} alt="Continuity"/>:!readOnly&&<Camera size={16}/>}
  {!readOnly&&<input hidden type="file" accept="image/*" capture="environment" onChange={async e=>{
   const file=e.target.files?.[0];if(!file)return;e.target.value=''
   try{const result=await attachFiles(doc,owner,[file]);say(result.failed.length?'Photo upload failed':'')}catch{say('Photo upload failed')}
  }}/>}
  {error&&<small>{error}</small>}
 </label>
}
