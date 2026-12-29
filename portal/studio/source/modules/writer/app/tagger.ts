import * as Y from 'yjs'
import {writingText,passageBlock} from './languageVersions'
import {visualInventory} from './visualAssets'
import {setSheetAppearance} from './sheetAppearance'
import {anchorText,assetsOf,tagProp,setPresence,type AssetAnchor} from './assets'
import {addTag,breakdownCategory,hasBreakdownTag,normalizedName,parseSceneHeading} from './catalog'
import {departmentName} from './departments'
import {editorOrigin,orderedBlocks} from './model'
import type {PassageTarget} from './PassageActions'

export type Tagger={categories:readonly string[];notify:(message:string)=>void;finish:()=>void}

type TaggedListener=(anchors:AssetAnchor[])=>void
const listeners=new WeakMap<Y.Doc,Set<TaggedListener>>()
export function onTagsApplied(doc:Y.Doc,listener:TaggedListener){
  let group=listeners.get(doc)
  if(!group){group=new Set();listeners.set(doc,group)}
  group.add(listener)
  return ()=>{group.delete(listener)}
}

export function applyDepartmentTags(doc:Y.Doc,targets:PassageTarget[],categories:readonly string[],readOnly:boolean,separate=false){
  const kinds=[...new Set(categories.map(breakdownCategory).filter(Boolean))]
  if(readOnly||!targets.length||!kinds.length)return ''
  const index=assetsOf(doc),rows=new Map(orderedBlocks(doc).map(b=>[b.get('id'),b]))
  const passages=targets.flatMap(t=>{
    const block=rows.get(t.blockId),scene=index.byBlock.get(t.blockId)
    if(!block||!scene)return []
    const text=writingText(block,t.language),translated=text!==block.get('text');const raw=text.toString().slice(t.start,t.end),quote=raw.trim()
    if(!quote)return []
    const start=t.start+raw.indexOf(quote),anchor=anchorText(passageBlock(block,text),start,start+quote.length)
    return anchor?[{scene,anchor,translated,text,start,end:start+quote.length}]:[]
  })
  if(!passages.length)return 'Select a word or phrase within a scene.'
  if(passages.some(p=>p.anchor.quote.length>500))return 'Choose a phrase of 500 characters or fewer per paragraph.'
  const mentions=doc.getMap('propMentions')
  const reassigned=new Map<string,string>()
  for(const [owner,category] of doc.getMap<string>('itemDepartments')){
    const asset=visualInventory(doc).items.get(owner)
    if(asset)reassigned.set(JSON.stringify([category,normalizedName(asset.name)]),owner)
  }
  const operations=passages.flatMap(({scene,anchor,start,end})=>kinds.flatMap(category=>{
    const {blockId,quote}=anchor
    const owner=!separate&&reassigned.get(JSON.stringify([category,normalizedName(quote)]))
    if(owner){
      const exists=doc.getArray<Y.Map<unknown>>('breakdownTags').toArray().some(t=>t.get('owner')===owner&&t.get('blockId')===blockId&&JSON.stringify(t.get('anchor'))===JSON.stringify(anchor))
      return exists?[]:[{scene,category,anchor,owner}]
    }
    if(category==='Props'){
      const key=JSON.stringify([blockId,anchor.from.item,anchor.to.item])
      const present=mentions.has(key)&&index.byScene.get(scene)?.some(prop=>prop.scenes.get(scene)?.some(use=>
        use.source==='tag'&&use.blockId===blockId&&use.start===start&&use.end===end))
      if(!separate&&present)return []
    }else{
      const name=category==='Locations'?parseSceneHeading(quote).location:quote
      if(!name)return []
      const inCast=category!=='Cast'||index.cast.get(scene)?.has(normalizedName(quote))
      if(inCast&&hasBreakdownTag(doc,scene,category,name,blockId,anchor))return []
    }
    return [{scene,category,anchor,owner:''}]
  }))
  if(operations.length)doc.transact(()=>{
    for(const {scene,category,anchor,owner} of operations){
      if(owner){
        const tag=new Y.Map<unknown>()
        for(const [key,value] of Object.entries({id:crypto.randomUUID(),sceneId:scene,owner,category,name:anchor.quote,blockId:anchor.blockId,anchor}))tag.set(key,value)
        doc.getArray<Y.Map<unknown>>('breakdownTags').push([tag])
        setSheetAppearance(doc,owner,scene,true)
      }else if(category==='Props')tagProp(doc,scene,anchor.quote,passages.find(p=>p.anchor===anchor)?.translated?undefined:anchor,separate,index)
      else{
        addTag(doc,scene,category,anchor.quote,anchor.blockId,passages.find(p=>p.anchor===anchor)?.translated?undefined:anchor)
        if(category==='Cast')setPresence(doc,scene,anchor.quote,true)
      }
      const part=passages.find(p=>p.anchor===anchor)
      if(part?.translated){
        // Individual attributes preserve multiple department tags on one translated phrase.
        part.text.format(part.start,part.end-part.start,{['assetTag:'+category]:anchor.quote})
      }
    }
  },editorOrigin)
  listeners.get(doc)?.forEach(listener=>listener(passages.map(p=>p.anchor)))
  const label=passages.length===1?'“'+passages[0].anchor.quote+'”':passages.length+' passages'
  return operations.length?'Tagged '+label+' · '+kinds.map(c=>departmentName(doc,c)).join(', '):label+' is already tagged.'
}
