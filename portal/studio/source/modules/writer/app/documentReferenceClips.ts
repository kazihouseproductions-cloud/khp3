import * as Y from 'yjs'
import {editorOrigin} from './model'
import {fieldText,referencesOf,treatmentsOf,treatmentScenes,type TreatmentRow} from './treatments'
import {messageAssetId,messageAssetKey} from './messageReferenceData'
import {visualInventory} from './visualAssets'
import {writableDiscussion} from './threadActors'
import {referenceAddress} from './documentLinks'

export const documentBoardKey='@document'
export type PDFRegion={x:number;y:number;width:number;height:number}
export type ClipSelection={sourceId:string;startAnchor?:Uint8Array;endAnchor?:Uint8Array;section?:string;field?:string;start?:number;end?:number;page?:number;endPage?:number;picture?:boolean;region?:PDFRegion;quote?:string}
export type DocumentClip={id:string;sourceId:string;kind:'pdf'|'link'|'document';title:string;section?:string;field?:string;quote:string;page?:number;endPage?:number;picture?:boolean;region?:PDFRegion;startAnchor?:Uint8Array;endAnchor?:Uint8Array}
export const clipsOf=(doc:Y.Doc)=>doc.getMap<DocumentClip>('documentReferenceClips')
const bindings=(doc:Y.Doc)=>doc.getMap<boolean>('documentClipItemLinks')
export const referenceSource=(doc:Y.Doc,id:string)=>referencesOf(doc).get(id)||treatmentsOf(doc).get(id)
export function validPDFRegion(value:unknown):value is PDFRegion{
  if(!value||typeof value!=='object')return false
  const v=value as PDFRegion
  return [v.x,v.y,v.width,v.height].every(Number.isFinite)&&v.x>=0&&v.y>=0&&v.width>0&&v.height>0&&v.x+v.width<=1.000001&&v.y+v.height<=1.000001
}
const validPage=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=1&&n<=100000
function sectionRow(row:TreatmentRow,section?:string){return section?treatmentScenes(row)?.get(section):row}
export function anchoredSelection(doc:Y.Doc,sel:ClipSelection):ClipSelection{
  const row=referenceSource(doc,sel.sourceId),text=row&&sel.field&&sectionRow(row,sel.section)?.get(sel.field)
  if(!(text instanceof Y.Text)||sel.start==null||sel.end==null||sel.start<0||sel.end>text.length||sel.end<=sel.start)return sel
  return {...sel,quote:text.toString().slice(sel.start,sel.end).slice(0,10000),
    startAnchor:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,sel.start)),
    endAnchor:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,sel.end,-1))}
}
export function materializeClip(doc:Y.Doc,sel:ClipSelection){
  if(!writableDiscussion(doc))return ''
  const src=referenceSource(doc,sel.sourceId)
  if(!src)return ''
  const type=src.get('kind'),kind=type==='pdf'?'pdf':type==='link'||type==='google'?'link':'document'
  const quote=(sel.quote||'').trim().slice(0,10000),field=sel.field&&['body','overview','synopsis','title'].includes(sel.field)?sel.field:undefined
  const section=kind==='document'?sel.section:undefined,inside=sectionRow(src,section)
  if(!inside||sel.region&&!validPDFRegion(sel.region)||sel.page&&!validPage(sel.page))return ''
  const clip:DocumentClip={id:'',sourceId:sel.sourceId,kind,title:fieldText(src,'title')||'Untitled document',quote}
  if(kind==='pdf'&&validPage(sel.page)){
    clip.page=sel.page
    if(validPage(sel.endPage)&&sel.endPage>sel.page)clip.endPage=sel.endPage
    if(sel.region){clip.region={...sel.region};if(sel.picture)clip.picture=true}
  }
  if(kind==='document'){
    if(section)clip.section=section
    if(field)clip.field=field
    const text=field&&inside.get(field)
    if(text instanceof Y.Text&&sel.startAnchor&&sel.endAnchor){
      const from=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(sel.startAnchor),doc)
      const to=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(sel.endAnchor),doc)
      if(!from||!to||from.type!==text||to.type!==text||from.index>=to.index)return ''
      clip.startAnchor=sel.startAnchor;clip.endAnchor=sel.endAnchor
      clip.quote=text.toString().slice(from.index,to.index).slice(0,10000)
    }else if(text instanceof Y.Text&&sel.start!=null&&sel.end!=null){
      if(!Number.isSafeInteger(sel.start)||!Number.isSafeInteger(sel.end)||sel.start<0||sel.end>text.length||sel.end<=sel.start)return ''
      clip.quote=text.toString().slice(sel.start,sel.end).slice(0,10000)
      clip.startAnchor=Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,sel.start))
      clip.endAnchor=Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,sel.end,-1))
    }
  }
  // Reuse one identity for the same page, region or selected text. The text
  // anchors identify distinct occurrences even if the selected words repeat.
  const key=(c:DocumentClip)=>JSON.stringify([c.sourceId,c.section,c.field,c.page,c.endPage,c.region,c.startAnchor&&[...c.startAnchor],c.endAnchor&&[...c.endAnchor],c.page?c.quote:undefined])
  const signature=key(clip),existing=[...clipsOf(doc).values()].find(c=>key(c)===signature)
  if(existing)return existing.id
  clip.id=crypto.randomUUID()
  doc.transact(()=>clipsOf(doc).set(clip.id,clip),editorOrigin)
  return clip.id
}
export function clipPresentation(doc:Y.Doc,id:string){
  const clip=clipsOf(doc).get(id)
  if(!clip)return undefined
  const source=referenceSource(doc,clip.sourceId),section=source&&sectionRow(source,clip.section)
  let text=clip.quote,live=true
  if(clip.startAnchor&&clip.endAnchor&&section){
    try{
      const from=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(clip.startAnchor),doc)
      const to=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(clip.endAnchor),doc)
      if(from&&to&&from.type===to.type&&from.type===section.get(clip.field||'')&&to.index>from.index)text=from.type.toString().slice(from.index,to.index)
      else live=false
    }catch{live=false}
  }else if(!text&&clip.kind==='document'&&section){
    text=fieldText(section,clip.field||(referencesOf(doc).has(clip.sourceId)?'body':clip.section?'synopsis':'overview'))
  }
  const address=source&&clip.kind==='link'?referenceAddress(fieldText(source,'url')):null
  return {clip,title:source?fieldText(source,'title')||'Untitled document':clip.title,text,source,sectionTitle:clip.section&&section?fieldText(section,'title'):'',live:!!section&&live,address}
}
export function linkClip(doc:Y.Doc,id:string,owner:string){
  if(!writableDiscussion(doc)||!clipsOf(doc).has(id)||!visualInventory(doc).items.has(owner))return false
  const key=JSON.stringify([id,messageAssetId(doc,owner)])
  if(!bindings(doc).has(key))doc.transact(()=>bindings(doc).set(key,true),editorOrigin)
  return true
}
export function unlinkClip(doc:Y.Doc,id:string,owner:string){
  if(!writableDiscussion(doc))return
  doc.transact(()=>{for(const key of bindings(doc).keys()){const [clip,item]=JSON.parse(key);if(clip===id&&messageAssetKey(doc,item)===owner)bindings(doc).delete(key)}},editorOrigin)
}
export function itemClips(doc:Y.Doc,owner:string){
  const ids=new Set<string>()
  for(const key of bindings(doc).keys()){const [clip,item]=JSON.parse(key);if(messageAssetKey(doc,item)===owner&&clipsOf(doc).has(clip))ids.add(clip)}
  return [...ids]
}
export function clipOwners(doc:Y.Doc,id:string){
  const keys=new Set<string>()
  for(const key of bindings(doc).keys()){const [clip,item]=JSON.parse(key);if(clip===id)keys.add(messageAssetKey(doc,item))}
  return [...keys]
}
