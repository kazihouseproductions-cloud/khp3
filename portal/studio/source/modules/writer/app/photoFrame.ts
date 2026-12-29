import type * as Y from 'yjs'
import {artworkById,imageOrigin} from './visualAssets'
import {recordArtworkChange,writableDiscussion} from './threadActors'

export type PhotoSource={id:string;src:string;sourceImageId?:string}
export type PhotoFrame={originalWidth:number;originalHeight:number;turn:0|1|2|3;x:number;y:number;width:number;height:number}
export const photoFrames=(doc:Y.Doc)=>doc.getMap<PhotoFrame>('photoFrames')
export const photoId=(image:PhotoSource)=>image.sourceImageId||image.id
export const fullPhoto=(width:number,height:number):PhotoFrame=>({originalWidth:width,originalHeight:height,turn:0,x:0,y:0,width:1,height:1})
export const isFullPhoto=(f:PhotoFrame)=>f.turn===0&&f.x===0&&f.y===0&&f.width===1&&f.height===1
const bound=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v))
export function usableFrame(f:PhotoFrame|undefined):f is PhotoFrame{
  return !!f&&Number.isInteger(f.originalWidth)&&f.originalWidth>0&&Number.isInteger(f.originalHeight)&&f.originalHeight>0&&[0,1,2,3].includes(f.turn)&&
    [f.x,f.y,f.width,f.height].every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&f.width>0&&f.height>0&&f.x+f.width<=1.000001&&f.y+f.height<=1.000001
}
export function photoFrame(doc:Y.Doc|null|undefined,image:PhotoSource){
  const value=doc&&photoFrames(doc).get(photoId(image))
  return value&&usableFrame(value)?value:null
}
export function rotatedSize(f:PhotoFrame){return f.turn%2?{width:f.originalHeight,height:f.originalWidth}:{width:f.originalWidth,height:f.originalHeight}}
export function presentedSize(f:PhotoFrame){const size=rotatedSize(f);return {width:Math.max(1,Math.round(size.width*f.width)),height:Math.max(1,Math.round(size.height*f.height))}}
export function setCrop(f:PhotoFrame,width=f.width,height=f.height,x=f.x+(f.width-width)/2,y=f.y+(f.height-height)/2){
  width=bound(width,.025,1);height=bound(height,.025,1)
  return {...f,width,height,x:bound(x,0,1-width),y:bound(y,0,1-height)}
}
export type CropHandle='move'|'nw'|'ne'|'sw'|'se'
export function dragPhotoFrame(frame:PhotoFrame,handle:CropHandle,dx:number,dy:number){
  if(handle==='move')return setCrop(frame,frame.width,frame.height,frame.x+dx,frame.y+dy)
  const min=.025,east=handle.endsWith('e'),south=handle.startsWith('s')
  const right=frame.x+frame.width,bottom=frame.y+frame.height
  const x=east?frame.x:bound(frame.x+dx,0,right-min)
  const y=south?frame.y:bound(frame.y+dy,0,bottom-min)
  const x2=east?bound(right+dx,x+min,1):right
  const y2=south?bound(bottom+dy,y+min,1):bottom
  return setCrop(frame,x2-x,y2-y,x,y)
}
export function turnPhoto(f:PhotoFrame):PhotoFrame{
  return {...f,turn:((f.turn+1)%4) as PhotoFrame['turn'],x:bound(1-f.y-f.height,0,1-f.height),y:f.x,width:f.height,height:f.width}
}
export function paintPhoto(ctx:CanvasRenderingContext2D,source:CanvasImageSource,f:PhotoFrame,width:number,height:number){
  const plane=rotatedSize(f),w=f.originalWidth,h=f.originalHeight
  const [a,b,c,d,x,y]=[[1,0,0,1,0,0],[0,1,-1,0,h,0],[-1,0,0,-1,w,h],[0,-1,1,0,0,w]][f.turn]
  const sx=width/(plane.width*f.width),sy=height/(plane.height*f.height)
  ctx.setTransform(a*sx,b*sy,c*sx,d*sy,(x-plane.width*f.x)*sx,(y-plane.height*f.y)*sy)
  ctx.drawImage(source,0,0,w,h)
  ctx.setTransform(1,0,0,1,0,0)
}
export function retainedPhoto(doc:Y.Doc,image:PhotoSource){
  const id=photoId(image),art=artworkById(doc).get(id)
  if(art)return art
  const attached=doc.getMap<PhotoSource>('feedbackAttachments').get(image.id)
  return attached&&photoId(attached)===id?attached:undefined
}
export function savePhotoFrame(doc:Y.Doc,image:PhotoSource,value:PhotoFrame,expected:PhotoFrame|null){
  const id=photoId(image),source=retainedPhoto(doc,image)
  if(!writableDiscussion(doc)||!source||source.src!==image.src||!usableFrame(value)||photoFrame(doc,image)!==expected)return false
  if(expected?Object.keys(value).every(k=>value[k as keyof PhotoFrame]===expected[k as keyof PhotoFrame]):isFullPhoto(value))return true
  doc.transact(()=>{
    const frames=photoFrames(doc)
    if(isFullPhoto(value))frames.delete(id);else frames.set(id,value)
    recordArtworkChange(doc,id,isFullPhoto(value)?'Restored original framing':'Adjusted photo framing')
  },imageOrigin)
  return true
}

export function framePoint(f:PhotoFrame|null,point:{x:number;y:number}){
  if(!f)return point
  const {x,y}=point,oriented=[{x,y},{x:1-y,y:x},{x:1-x,y:1-y},{x:y,y:1-x}][f.turn]
  const visible={x:(oriented.x-f.x)/f.width,y:(oriented.y-f.y)/f.height}
  return visible.x>=0&&visible.x<=1&&visible.y>=0&&visible.y<=1?visible:null
}
