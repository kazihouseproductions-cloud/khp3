'use client'

import {useContext,useLayoutEffect, useRef, useState, type DragEvent, type ClipboardEvent} from 'react'
import {ImagePlus, X} from 'lucide-react'
import {referenceThumbnail} from './referenceImage'
import {ImageThumb} from './ImageViewer'
import {ImageViewerScope} from './ArtFeedback'
import {boardDragType,readBoardDrag} from './projectBoardDrag'
import {feedbackCopy,projectArtwork} from './artworkTargets'
import type {ImageRef} from './visualAssets'
import type {DraftImage,FeedbackImage} from './feedback'

export function useFeedbackUpload(writable:boolean, accept:(image:DraftImage)=>boolean | void) {
  const {doc}=useContext(ImageViewerScope),surface=useRef<HTMLElement|null>(null)
  const [pending,setPending]=useState(0),[error,setError]=useState(''),[over,setOver]=useState(false)
  const current=useRef({writable,accept}), mounted=useRef(false)
  useLayoutEffect(()=>{current.current={writable,accept}},[writable,accept])
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  useLayoutEffect(()=>{
    const el=surface.current
    if(!el||!doc)return
    function receive(event:Event){
      const e=event as CustomEvent<{doc:typeof doc;image:ImageRef}>
      e.stopPropagation()
      if(e.detail.doc!==doc||!current.current.writable)return
      const ref=projectArtwork(doc!,e.detail.image.id)
      if(ref&&current.current.accept(feedbackCopy(ref))!==false)e.preventDefault()
    }
    el.addEventListener('cutroom-bind-image',receive)
    return()=>el.removeEventListener('cutroom-bind-image',receive)
  },[doc])
  async function add(files:File[]) {
    if(!current.current.writable || !files.length)return
    setPending(n=>n+1);setError('')
    const failed:string[]=[]
    try {
      for(const file of files){
        if(!mounted.current || !current.current.writable)return
        try {
          let ready=file
          if(process.env.KHP_AUTH && !['image/jpeg','image/png'].includes(file.type)){
            if(file.type!=='image/webp')throw Error('Choose a JPEG, PNG or WebP image.')
            const bitmap=await createImageBitmap(file)
            try{
              const canvas=document.createElement('canvas')
              canvas.width=bitmap.width;canvas.height=bitmap.height
              canvas.getContext('2d')!.drawImage(bitmap,0,0)
              const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Image could not be read")),'image/png'))
              ready=new File([png],file.name+'.png',{type:'image/png'})
            }finally{bitmap.close()}
          }
          const src=process.env.KHP_AUTH ? await parent.qStudio.uploadComment(ready) : await referenceThumbnail(file)
          const image={id:crypto.randomUUID(),name:file.name || 'Image',src}
          if(!mounted.current || !current.current.writable)return
          if(current.current.accept(image)===false){setError('This comment changed before the image could be attached.');return}
        } catch(error) {
          if(process.env.KHP_AUTH && mounted.current){setError(error instanceof Error?error.message:'Could not attach image. Check your upload access.');return}
          failed.push(file.name)
        }
      }
      if(mounted.current && failed.length)setError('Could not read '+failed.join(', ')+'. Choose a JPEG, PNG or WebP image.')
    } finally {if(mounted.current)setPending(n=>n-1)}
  }
  function drag(event:DragEvent) {
    if(!event.dataTransfer.types.includes('Files')&&!event.dataTransfer.types.includes(boardDragType))return
    event.preventDefault();event.stopPropagation()
    event.dataTransfer.dropEffect=writable?'copy':'none'
    if(writable)setOver(true)
  }
  return {pending:pending>0, error, add, over, handlers:{
    ref:(el:HTMLElement|null)=>{surface.current=el},
    onDragEnter:drag,onDragOver:drag,
    onPaste:(event:ClipboardEvent)=>{
      if(!writable)return
      const items=Array.from(event.clipboardData.items||[]).filter(item=>item.kind==='file' && item.type.startsWith('image/'))
      const files=items.length ? items.map(item=>item.getAsFile()).filter((file):file is File=>!!file) : Array.from(event.clipboardData.files||[]).filter(file=>file.type.startsWith('image/'))
      if(!files.length)return
      event.preventDefault();event.stopPropagation();void add(files)
    },
    onDragLeave:(event:DragEvent)=>{if(event.currentTarget.contains(event.relatedTarget as Node|null))return;setOver(false)},
    onDrop:(event:DragEvent)=>{
      if(event.dataTransfer.types.includes(boardDragType)){
        event.preventDefault();event.stopPropagation();setOver(false)
        if(!writable||!doc)return
        const ink=readBoardDrag(event.dataTransfer,doc),ref=ink?.imageId&&projectArtwork(doc,ink.imageId)
        if(ref)current.current.accept(feedbackCopy(ref));else setError('Drag a picture from this project.')
        return
      }
      if(!event.dataTransfer.types.includes('Files'))return
      event.preventDefault();event.stopPropagation();setOver(false)
      if(writable)void add(Array.from(event.dataTransfer.files))
    },
  }}
}

export function FeedbackPicker({label,add}:{label:string;add:(files:File[])=>Promise<void>}) {
  return <label className="fb-picker fb-icon" title={label}><ImagePlus size={15}/><input type="file" aria-label={label}
    accept="image/jpeg,image/png,image/webp" multiple onChange={event=>{
      const files=Array.from(event.currentTarget.files || []);event.currentTarget.value='';void add(files)
    }}/></label>
}

export function FeedbackGallery({images,remove}:{images:(DraftImage|FeedbackImage)[];remove?:(id:string)=>void}) {
  if(!images.length)return null
  return <div className="fb-gallery">{images.map(image=><div className="fb-image" key={image.id}>
    <ImageThumb allowFeedback={'messageId' in image} image={{...image,owner:'feedback',added:'added' in image?image.added:0,stage:''}} label={'View attachment '+image.name}
      hoverDetail={'author' in image?'Attached by '+image.author:undefined}/>
    {remove&&<button type="button" className="fb-remove" aria-label={'Remove '+image.name} onClick={()=>remove(image.id)}><X size={12}/></button>}
  </div>)}</div>
}

export function UploadStatus({upload}:{upload:ReturnType<typeof useFeedbackUpload>}) {
  const message=upload.error || (upload.pending?'Adding images…':'')
  return message?<small className="fb-upload-status" role="status">{message}</small>:null
}
