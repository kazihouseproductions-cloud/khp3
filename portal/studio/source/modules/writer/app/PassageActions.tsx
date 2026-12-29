'use client'
import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import * as Y from 'yjs'
import {BookPlus,ExternalLink,MessageCircle,Plus} from 'lucide-react'
import {useOpenAsset} from './VisualDetails'
import {displayAssetName} from './assetNames'
import {blockField as fieldFor,domIndex as offset,inkRect,paperRange} from './paperSelection'
import {activeDepartments,departmentName} from './departments'
import {departmentRemoved} from './catalog'
import {TagDepartmentSymbol} from './TagDepartmentSymbol'
import {correctWord,ignoredSpellingAt,isSpellingOccurrence,learnWord,learnedToken,loadSpellBook,misspelt,projectWords,setSpellingIgnored,suggestions,type SpellBook} from './spelling'
import type {Revision} from './revisions'
import {assetsAt,visualInventory} from './visualAssets'
import './tagSpelling.css'
import { assetsOf,nextPropVariant,anchorText, type AssetAnchor } from './assets'
import { orderedBlocks } from './model'
import {languageBlock,writingText,passageBlock} from './languageVersions'
import {HighlightSwatches} from './HighlightSwatches'

export type PassageTarget = {language?:string;blockId:string; start:number; end:number}
export type PassagePopup = { focusAfterCorrection?:(block:string,at:number)=>void; x:number; y:number; blockId:string; quote:string; ranges:AssetAnchor[]; mode:'actions'|'highlight'|'selection'; rects:{left:number;right:number;top:number;bottom:number}[] }

export function wordAt(text:string, at:number) {
  const matches = text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}\u200c\u200d]*(?:['’‐-][\p{L}\p{N}][\p{L}\p{N}\p{M}\u200c\u200d]*)*/gu)
  for (const m of matches) {
    const start = m.index!, end = start + m[0].length
    if (start <= at && (at < end || at === end && !/[\p{L}\p{N}\p{M}]/u.test(text[at] || ' '))) return {start,end}
    if (start > at) break
  }
}
export function atPoint(el:HTMLElement,x:number,y:number) {
  const d=document as Document & {caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;caretRangeFromPoint?:(x:number,y:number)=>Range|null}
  const p=d.caretPositionFromPoint?.(x,y), r=p ? null : d.caretRangeFromPoint?.(x,y)
  const n=p?.offsetNode || r?.startContainer
  return n && el.contains(n) ? offset(el,n,p?.offset ?? r!.startOffset) : undefined
}
export function selectedTargets(doc:Y.Doc, point?:{el:HTMLElement;x:number;y:number}, expandWord=false):PassageTarget[] {
  const sel=window.getSelection(), r=sel?.rangeCount ? sel.getRangeAt(0) : null
  const a=fieldFor(r?.startContainer || null), root=(point?.el || a || fieldFor(sel?.anchorNode || null))?.closest<HTMLElement>('.sp-paper-host')
  const language=root?.dataset.language
  const rows=orderedBlocks(doc)
  const index=point ? atPoint(point.el,point.x,point.y):undefined
  const range=r && root && !r.collapsed ? paperRange(root,r) : null
  if(range){
    const first=rows.findIndex(row=>row.get('id')===range.a.dataset.block), last=rows.findIndex(row=>row.get('id')===range.b.dataset.block)
    if(first>=0 && last>=first){
      const targets=rows.slice(first,last+1).map((row,i)=>({language,blockId:row.get('id'),start:i===0?range.start:0,end:i===last-first?range.end:writingText(row,language).length})).filter(t=>t.end>t.start)
      if(!point || index!==undefined && targets.some(t=>t.blockId===point.el.dataset.block && t.start<=index && t.end>=index))return targets
    }
  }
  const field=point?.el || a
  const row=field && rows.find(row=>row.get('id')===field.dataset.block)
  if(!field || !row) return []
  const at=index ?? (r && a===field ? offset(field,r.startContainer,r.startOffset) : undefined)
  if(at===undefined)return []
  return [{language,blockId:row.get('id'),...((expandWord ? wordAt(writingText(row,language).toString(),at) : null) || {start:at,end:at})}]
}
export function makePopup(doc:Y.Doc, mode:PassagePopup['mode'], x:number,y:number, point?:{el:HTMLElement;x:number;y:number}):PassagePopup|undefined {
  const targets=selectedTargets(doc,point,mode!=='selection')
  if (!targets.length) return
  const byId=new Map(orderedBlocks(doc).map(b=>[b.get('id'),b]))
  const ranges=targets.flatMap(t=>{
    const block=byId.get(t.blockId)!;const anchor=anchorText(passageBlock(block,writingText(block,t.language)),t.start,t.end)
    return anchor?[{...anchor,language:t.language}]:[]
  })
  const host=(point?.el || fieldFor(window.getSelection()?.anchorNode || null))?.closest('.sp-paper-host')
  const fields=new Map(Array.from(host?.querySelectorAll<HTMLElement>('[data-block]') || [], el=>[el.dataset.block,el]))
  const viewport=host?.closest('.dept-scroll,.canvas')?.getBoundingClientRect()
  const rects=targets.flatMap(t=>{
    const el=fields.get(t.blockId),bounds=el?.getBoundingClientRect()
    if(!el || !bounds || viewport && (bounds.bottom<=viewport.top || bounds.top>=viewport.bottom))return []
    return inkRect(el,t.start,t.end).filter(r=>r.top<(viewport?.bottom||innerHeight) && r.bottom>(viewport?.top||0)).map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}))
  })
  return {x,y,mode,blockId:targets[0].blockId,quote:ranges.map(r=>r.quote).join(' '),ranges,rects}

}
export function resolvePassages(doc:Y.Doc, ranges:AssetAnchor[]) {
  const byId=new Map(orderedBlocks(doc).map(b=>[b.get('id'),b]))
  return ranges.flatMap(r=>{
    const block=byId.get(r.blockId),text=block&&writingText(block,r.language)
    const a=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(r.from),doc)
    const b=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(r.to),doc)
    return a && b && text && a.type===text && b.type===text && a.index<b.index ? [{text,language:r.language,blockId:r.blockId,start:a.index,end:b.index}] : []
  })
}
// A context click inside a multiword item can cover just one of its words.
export function popupAssets(doc:Y.Doc,popup:PassagePopup){
  if(popup.ranges.length!==1)return []
  const match=resolvePassages(doc,popup.ranges)[0]
  if(!match)return []
  const hits=visualInventory(doc).byBlock.get(match.blockId)||[]
  return assetsAt(doc,match.blockId,match.start).filter(asset=>!departmentRemoved(doc,asset.category)&&hits.some(hit=>hit.key===asset.key&&hit.start<=match.start&&hit.end>=match.end))
}
export default function PassageActions({doc,spelling,readOnly=false,revision,undoManager,onCorrect,popup,canTag,tag,note,highlight,close,options=activeDepartments(doc)}:{doc:Y.Doc;spelling:boolean;readOnly?:boolean;revision?:Revision;undoManager?:Y.UndoManager|null;onCorrect?:(block:string,at:number)=>void;options?:string[];popup:PassagePopup;canTag:boolean;tag:(c:string,separate?:boolean)=>void;note:()=>void;highlight:(c:string|null)=>void;close:()=>void}) {
  const openAsset=useOpenAsset(),[more,setMore]=useState(false)
  const [dict,setDict]=useState<SpellBook|null>()
  useEffect(()=>{let active=true;if(spelling&&!readOnly)void loadSpellBook().then(book=>{if(active)setDict(book)});return()=>{active=false}},[spelling,readOnly])
  function spellingTarget(){
    if(readOnly||!spelling||popup.mode==='highlight'||popup.ranges.length!==1)return
    const match=resolvePassages(doc,popup.ranges)[0]
    if(match&&isSpellingOccurrence(match.text.toString(),match.start,match.end,popup.quote))return match
  }
  const target=spellingTarget(),word=target?popup.quote:'',names=projectWords(doc)
  const ignored=!!target&&!!ignoredSpellingAt(doc,target.blockId,target.start,target.end)
  const unknown=!!word&&!learnedToken(word,names)&&(ignored||dict===null||misspelt(word,dict||null,names)||!/^[-a-z'’]+$/i.test(word))
  const alternatives=useMemo(()=>unknown&&!ignored?suggestions(word,dict||null,names):[],[unknown,ignored,word,dict,names])
  const existingItems=popupAssets(doc,popup),existing=existingItems.find(a=>a.category==='Props')
  function spellingAction(action:'learn'|'ignore'|'check'|'replace',replacement=''){
    const match=spellingTarget(),block=match&&orderedBlocks(doc).find(b=>b.get('id')===match.blockId)
    if(!match||!block){close();return}
    undoManager?.stopCapturing()
    if(action==='learn')learnWord(doc,word)
    else if(action==='replace')correctWord(passageBlock(block,match.text),match.start,match.end,word,replacement,revision)
    else setSpellingIgnored(passageBlock(block,match.text),match.start,match.end,word,action==='ignore')
    undoManager?.stopCapturing()
    close()
    const caret=action==='replace'?match.start+replacement.length:match.end
    const refocus=popup.focusAfterCorrection||onCorrect
    refocus?.(match.blockId,caret)
  }
  // A mixed selection has no checked swatch. Ignore formatting on adjacent text.
  const selectedColors=new Set<string|null>()
  if(!readOnly){
    for(const {text,start,end} of resolvePassages(doc,popup.ranges)){
      let offset=0
      for(const run of text.toDelta()){
        const next=offset+(typeof run.insert==='string'?run.insert.length:1)
        if(next>start&&offset<end)selectedColors.add(String(run.attributes?.highlight||'').toLowerCase()||null)
        if(next>=end)break
        offset=next
      }
    }
  }
  const selectedColor=selectedColors.size===1?[...selectedColors][0]:undefined
  const box=useRef<HTMLDivElement>(null)
  const [pos,setPos]=useState({left:popup.x,top:popup.y})
  useLayoutEffect(()=>{
    const r=box.current?.getBoundingClientRect();if(!r)return
    const near=popup.rects.reduce((best,v)=>Math.abs((v.top+v.bottom)/2-popup.y)<Math.abs((best.top+best.bottom)/2-popup.y)?v:best,popup.rects[0]||{top:popup.y,bottom:popup.y,left:popup.x,right:popup.x})
    const clamp=(n:number,upper:number)=>Math.max(6,Math.min(n,upper-6))
    const above=Math.min(...popup.rects.map(v=>v.top)),below=Math.max(...popup.rects.map(v=>v.bottom))
    const options=[[near.left,near.bottom+7],[near.left,near.top-r.height-7],[near.right+8,near.top],[near.left-r.width-8,near.top],[popup.x,below+7],[popup.x,above-r.height-7],[innerWidth-r.width-7,near.top],[6,near.top],[popup.x,6]]
    const scored=options.filter(c=>c.every(Number.isFinite)).map(([x,y],order)=>{
      const left=clamp(x,innerWidth-r.width),top=clamp(y,innerHeight-r.height)
      const overlap=popup.rects.reduce((sum,rect)=>sum+Math.max(0,Math.min(left+r.width,rect.right)-Math.max(left,rect.left))*Math.max(0,Math.min(top+r.height,rect.bottom)-Math.max(top,rect.top)),0)
      return {left,top,score:overlap*100+order}
    }).sort((a,b)=>a.score-b.score)
    if(scored[0])setPos({left:scored[0].left,top:scored[0].top})
  },[popup,more,unknown,ignored,alternatives.length,existingItems.length])
  useEffect(()=>{const el=box.current
    if(popup.mode!=='selection')el?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({preventScroll:true})
    const inMenu=(target:EventTarget|null)=>el?.contains(target as Node)||target instanceof Element&&!!target.closest('.department-picker-panel')
    const outside=(e:PointerEvent)=>{if(!inMenu(e.target))close()}
    const keyboard=(e:KeyboardEvent)=>{if(!inMenu(e.target) && (e.key==='Escape' || !['Shift','Control','Meta','Alt'].includes(e.key)))close()}
    const scroll=(e:Event)=>{if(!inMenu(e.target))close()}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',keyboard);window.addEventListener('resize',close);document.addEventListener('scroll',scroll,true)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',keyboard);window.removeEventListener('resize',close);document.removeEventListener('scroll',scroll,true)}
  },[close,popup.mode])
  const other=options.filter(c=>!['Props','Cast','Art'].includes(c))
  return <div className={"passage-popup "+(popup.mode==='selection'?'selection-popup':popup.mode==='highlight'?'passage-colors':'')} onMouseDown={e=>{if(!(e.target as Element).closest("select,input,.department-picker-panel"))e.preventDefault()}} style={pos} ref={box} role="menu" aria-label={popup.mode==='highlight'?'Highlight passage':'Passage actions'} onKeyDown={e=>{
    if((e.target as Element).closest('.department-picker-panel'))return
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
    if((e.target as Element).closest('select'))return
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
      const items=Array.from(box.current!.querySelectorAll<HTMLElement>('button:not(:disabled)'))
      const i=items.indexOf(document.activeElement as HTMLElement)
      const j=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length
      e.preventDefault();items[j]?.focus()
    }
  }}>
    {popup.mode!=='highlight'&&<>
      {!readOnly&&<button role="menuitem" className="passage-comment" onClick={note}><MessageCircle size={16}/>Add comment</button>}
      {(readOnly||popup.mode==='actions')&&existingItems.map(asset=><button key={asset.key} role="menuitem" className="open-script-tag"
        onClick={()=>{close();openAsset(asset.key,assetsOf(doc).byBlock.get(popup.blockId))}}><ExternalLink size={13}/><span>Open {displayAssetName(asset.category,asset.name)}</span><small>{departmentName(doc,asset.category)}</small></button>)}
      {unknown&&<section className="passage-spell" aria-label="Spelling">
        <div className="passage-spell-heading">
          <button role="menuitem" className="learn-word" title="Accept this word throughout the screenplay" onClick={()=>spellingAction('learn')}><BookPlus size={14} aria-hidden/>Learn word</button>
          <button role="menuitem" className="ignore-word" title={ignored?'Check the spelling of this occurrence again':'Ignore this occurrence only'} onClick={()=>spellingAction(ignored?'check':'ignore')}>{ignored?'Check again':'Ignore once'}</button>
        </div>
        {alternatives.length>0&&<div className="spell-suggestions" role="group" aria-label="Suggested spellings">{alternatives.map(x=><button key={x} role="menuitem" aria-label={'Change to '+x} onClick={()=>spellingAction('replace',x)}>{x}</button>)}</div>}
      </section>}
      {!readOnly&&canTag&&<><div className="direct-tag-buttons" role="group" aria-label="Tag as">
        {[['Props','Prop'],['Art','Art'],['Cast','Character']].filter(([category])=>options.includes(category)).map(([k,base])=>{
          const name=departmentName(doc,k),renamed=!(name===k||k==='Cast'&&name==='Characters'),label=renamed?name:base
          return <button key={k} role="menuitem" aria-label={label} data-renamed={renamed||undefined} title={'Tag as '+label} onClick={()=>tag(k)}><TagDepartmentSymbol doc={doc} category={k}/>{k==='Cast'&&!renamed?'Char':label}</button>
        })}
        {other.length>0&&<button role="menuitem" className="more-tag-categories" aria-expanded={more} aria-label="More tag categories" title="More tag categories" onClick={()=>setMore(!more)}><Plus size={14}/></button>}
      </div>{more&&<div className="other-tag-list" role="group" aria-label="Other tag categories">{other.map(c=><button key={c} type="button" role="menuitem" onClick={()=>tag(c)}><TagDepartmentSymbol doc={doc} category={c}/>{departmentName(doc,c)}</button>)}
      </div>}
      {existing&&<button role="menuitem" className="split-prop" title="Create a separate prop for this occurrence" onClick={()=>tag('Props',true)}>Use as {nextPropVariant(doc,existing.name)}</button>}</>}
    </>}
    {!readOnly&&popup.ranges.length>0&&<HighlightSwatches current={selectedColor} apply={highlight}/>}
  </div>
}
