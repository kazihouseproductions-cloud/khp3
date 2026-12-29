'use client'
import {useEffect,useLayoutEffect,useCallback,useSyncExternalStore,useMemo,useReducer,useRef,useState,type ReactNode} from 'react'
import * as Y from 'yjs'
import {orderedBlocks,type ScriptBlock} from './model'
import {editCardParagraph} from './passageEdits'
import type {Revision} from './revisions'
import {screenplayLayout} from './sceneLayout'
import {pageVariables} from './pageGeometry'
import {defaultStyle,stylesOf,fontStack,sceneNumbers} from './writing'
import {inLanguageScope,languageColor,languageName,languageOptions,languagePassage,languageScope,originalLanguage,translationText,writeTranslation,type LanguageDisplay} from './languageVersions'
import {Link2} from 'lucide-react'
import {languageSelection,pairedWord,selectLanguageText,watchLanguageSelection,type TextRange} from './languageSelection'
import './languages.css'

export function useLanguageUpdates(doc:Y.Doc){
  const [,update]=useReducer((v:number)=>v+1,0)
  useEffect(()=>{doc.on('update',update);update();return()=>{doc.off('update',update)}},[doc])
}
export type LanguageManuscriptProps={doc:Y.Doc;readOnly:boolean;activeId?:string;onActive?:(id:string)=>void;revision?:Revision;value:LanguageDisplay}
type PassageProps={doc:Y.Doc;block:ScriptBlock;language:string;source:boolean;readOnly:boolean;onActive?:LanguageManuscriptProps['onActive'];revision?:Revision;color:string;match?:TextRange}
function markedText(text:string,match?:TextRange){
  if(!match||match.start>=text.length||match.end<=match.start)return text
  return <>{text.slice(0,match.start)}<mark>{text.slice(match.start,match.end)}</mark>{text.slice(match.end)}</>
}
function Passage({doc,block,language,source,readOnly,onActive,revision,color,match}:PassageProps){
  const id=block.get('id'),type=block.get('type'),live=source?block.get('text').toString():languagePassage(doc,id,language)
  const [draft,setDraft]=useState<string|null>(null),[conflict,markConflict]=useState(false)
  const composing=useRef<{base:string;points:Y.RelativePosition[]}|null>(null),ended=useRef<string|null>(null)
  function change(before:string,next:string,positions?:Y.RelativePosition[]){
    if(readOnly)return
    const saved=source?editCardParagraph(block,before,next,revision,positions):writeTranslation(doc,id,language,before,next,positions)
    setDraft(saved?null:next);markConflict(!saved)
  }
  const label=(source?'Original ':'Translation · ')+type+' · '+languageName(language),value=draft??live
  function selection(start:number,end:number,text:string){
    if(end<=start||!text.slice(start,end).trim()){selectLanguageText(doc,null);return}
    selectLanguageText(doc,{id,language,start,end,text:text.slice(start,end)})
    onActive?.(id)
  }
  function readSelection(node:HTMLElement){
    const chosen=node.ownerDocument.getSelection()
    if(!chosen?.rangeCount||chosen.isCollapsed){selectLanguageText(doc,null);return}
    const r=chosen.getRangeAt(0)
    if(!node.contains(r.startContainer)||!node.contains(r.endContainer))return
    const before=r.cloneRange();before.selectNodeContents(node);before.setEnd(r.startContainer,r.startOffset)
    const start=before.toString().length
    selection(start,start+r.toString().length,live)
  }
  if(readOnly)return <div className="language-ink" lang={language} dir="auto" style={{color,fontFamily:doc.getMap<string>('languageFonts').get(language)?fontStack(doc.getMap<string>('languageFonts').get(language)!):undefined,fontWeight:doc.getMap('languageBold').get(language)?700:undefined}} onPointerUp={e=>readSelection(e.currentTarget)} onKeyUp={e=>readSelection(e.currentTarget)}>{markedText(live||'\u00a0',match)}</div>
  return <><label className="language-input" dir="auto" lang={language} style={{color,fontFamily:doc.getMap<string>('languageFonts').get(language)?fontStack(doc.getMap<string>('languageFonts').get(language)!):undefined,fontWeight:doc.getMap('languageBold').get(language)?700:undefined}}>
    <span className="language-measure" aria-hidden>{(value||' ')+'\u200b'}</span>
    {match&&<span className="language-match" aria-hidden>{markedText(value,match)}</span>}
    <textarea rows={1} aria-label={label} lang={language} dir="auto" spellCheck autoCapitalize="off"
      placeholder={source?type:'Translate '+type.toLowerCase()+'…'} value={value} onFocus={()=>onActive?.(id)}
      onSelect={e=>{const el=e.currentTarget;selection(el.selectionStart,el.selectionEnd,el.value)}}
      onCompositionStart={e=>{
        if(conflict)return
        setDraft(e.currentTarget.value)
        const shared=source?block.get('text'):translationText(doc,id,language,true)!
        composing.current={base:e.currentTarget.value,points:Array.from({length:shared.length+1},(_,i)=>Y.createRelativePositionFromTypeIndex(shared,i,i?-1:0))}
      }}
      onCompositionEnd={e=>{
        const state=composing.current;composing.current=null;ended.current=e.currentTarget.value
        if(state)change(state.base,e.currentTarget.value,state.points)
      }}
      onChange={e=>{
        const next=e.currentTarget.value,last=ended.current;ended.current=null
        if(!composing.current&&next===last)return
        if(conflict||composing.current)setDraft(next)
        else change(live,next)
      }}/>
  </label>{conflict&&<div className="language-conflict" role="status">This passage changed while you typed.
    <button type="button" onClick={()=>change(live,value)}>Use my text</button>
    <button type="button" onClick={()=>{setDraft(null);markConflict(false)}}>Use current text</button></div>}</>
}

// Match a passage and its fractional offset, since two scripts may wrap differently.
export function syncLanguageScroll(from:HTMLElement,to:HTMLElement){
  const rows=Array.from(from.querySelectorAll<HTMLElement>('[data-language-row]'))
  if(!rows.length)return
  const top=from.getBoundingClientRect().top
  let lo=0,hi=rows.length
  while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid].getBoundingClientRect().top<=top)lo=mid+1;else hi=mid}
  const i=Math.max(0,lo-1),row=rows[i],box=row.getBoundingClientRect()
  const counterpart=to.querySelector<HTMLElement>('[data-language-row="'+CSS.escape(row.dataset.languageRow!)+'"]')
  if(!counterpart)return
  const limit=Math.max(0,to.scrollHeight-to.clientHeight)
  if(from.scrollTop<=0){to.scrollTop=0;return}
  if(from.scrollTop+from.clientHeight>=from.scrollHeight-1){to.scrollTop=limit;return}
  const next=rows[i+1]?.getBoundingClientRect().top??box.bottom
  const targetBox=counterpart.getBoundingClientRect(),targetNext=counterpart.nextElementSibling?.getBoundingClientRect().top??targetBox.bottom
  const ratio=Math.min(1,Math.max(0,(top-box.top)/Math.max(1,next-box.top)))
  to.scrollTop=Math.max(0,Math.min(limit,to.scrollTop+targetBox.top-to.getBoundingClientRect().top+ratio*(targetNext-targetBox.top)))
}
export function LanguageManuscript({doc,value,readOnly,activeId,onActive,revision}:LanguageManuscriptProps){
  useLanguageUpdates(doc)
  const root=useRef<HTMLDivElement>(null),a=useRef<HTMLDivElement>(null),b=useRef<HTMLDivElement>(null),expected=useRef(new WeakMap<HTMLElement,number>())
  const original=originalLanguage(doc),target=languageOptions(doc).some(x=>x.code===value.language)&&value.language!==original?value.language:''
  const mode=target?value.view:'original',scope=languageScope(doc,target),numbers=sceneNumbers(doc),blocks=orderedBlocks(doc)
  const chosen=useSyncExternalStore(useCallback(fn=>watchLanguageSelection(doc,fn),[doc]),()=>languageSelection(doc),()=>null)
  const selection=chosen&&languagePassage(doc,chosen.id,chosen.language).slice(chosen.start,chosen.end)===chosen.text?chosen:null
  const other=selection?.language===original?target:original
  const pairedText=selection&&other?languagePassage(doc,selection.id,other):''
  const matched=useMemo(()=>selection&&other?pairedWord(doc,selection,other):undefined,[doc,selection,other,pairedText])
  const originalColor=languageColor(doc,original),targetColor=target?languageColor(doc,target):originalColor
  useLayoutEffect(()=>{
    if(!activeId||!root.current||root.current.contains(document.activeElement))return
    for(const pane of root.current.querySelectorAll<HTMLElement>('.language-scroll')){
      const row=pane.querySelector<HTMLElement>('[data-language-row="'+CSS.escape(activeId)+'"]')
      if(!row)continue
      const rect=row.getBoundingClientRect(),area=pane.getBoundingClientRect()
      if(rect.top<area.top||rect.top>=area.bottom)pane.scrollTop+=rect.top-area.top-8
    }
  },[activeId,mode,doc])
  function scroll(from:HTMLElement,to:HTMLElement|null){
    if(!to)return
    const last=expected.current.get(from);expected.current.delete(from)
    if(last!==undefined&&Math.abs(last-from.scrollTop)<1)return
    syncLanguageScroll(from,to);expected.current.set(to,to.scrollTop)
  }
  function field(block:ScriptBlock,translated:boolean){
    const source=!translated||!inLanguageScope(block.get('type'),scope)
    const language=source?original:target,id=block.get('id')
    const match=selection?.id===id?(selection.language===language?selection:language===other?matched:undefined):undefined
    return <Passage key={language+id} color={source?originalColor:targetColor} match={match} doc={doc} block={block} source={source} language={source?original:target} readOnly={readOnly||translated&&source} onActive={onActive} revision={revision}/>
  }
  function row(block:ScriptBlock,content:ReactNode,parallel=false){
    const id=block.get('id'),type=block.get('type')
    const style=stylesOf(doc).get(type)||defaultStyle(type)
    const alignment=String(block.get('alignment')||'')
    return <div style={{fontFamily:fontStack(style.font),fontWeight:style.bold?'bold':'normal',fontStyle:style.italic?'italic':'normal',textDecoration:style.underline?'underline':undefined,textTransform:style.caps?'uppercase':undefined,fontSize:style.size/12+'em',textAlign:alignment==='left'||alignment==='right'||alignment==='center'?alignment:undefined}} key={id} data-language-row={id} data-element={type} data-current={id===(selection?.id||activeId)||undefined} data-linked={selection?.id===id||undefined} className={'language-row'+(parallel?' language-pair':'')}>
      {type==='Scene Heading'&&doc.getMap('meta').get('sceneNumbers')!==false&&numbers.get(id)&&<span className="language-scene-number" aria-hidden>{numbers.get(id)}</span>}{content}</div>
  }
  const layout=screenplayLayout(doc)
  function pages(render:(block:ScriptBlock)=>ReactNode){
    return layout.pages.map((page,index)=><section key={index} className="language-page" aria-label={'Screenplay page '+layout.labels[index]}>
      {doc.getMap('meta').get('pageNumbers')!==false&&(index>0||doc.getMap('meta').get('firstPageNumber')!==false)&&<span className="language-page-folio" aria-hidden>{layout.labels[index]}.</span>}
      {page.flatMap(r=>'entry' in r?[r.entry]:r.columns.flat()).map(entry=>render(entry.block))}
    </section>)
  }
  function script(translated:boolean){return pages(block=>row(block,field(block,translated)))}
  return <div className="language-manuscript" style={pageVariables(doc)} ref={root} data-view={mode}>
    {mode==='dual'||mode==='side'?<div className="language-compare-head"><span style={{color:originalColor}}>{languageName(original)}</span><span style={{color:targetColor}}>{languageName(target)}</span>
      {mode==='dual'&&<small className="language-scroll-lock" title="The two scripts scroll together"><Link2 size={13}/>Scroll locked</small>}</div>:null}
    {mode==='dual'?<div className="language-dual">
      <div className="language-scroll" aria-label={'Original screenplay · '+languageName(original)} role="region" tabIndex={0} ref={a} onScroll={e=>scroll(e.currentTarget,b.current)}>{script(false)}</div>
      <div className="language-scroll" aria-label={'Translated screenplay · '+languageName(target)} role="region" tabIndex={0} ref={b} onScroll={e=>scroll(e.currentTarget,a.current)}>{script(true)}</div>
    </div>:<div className="language-scroll" aria-label="Language manuscript" role="region" tabIndex={0}>
      {mode==='side'?pages(block=>block.get('type')==='Character'?row(block,<>{field(block,false)}{inLanguageScope('Character',scope)&&<div>{field(block,true)}</div>}</>):inLanguageScope(block.get('type'),scope)?row(block,<><div>{field(block,false)}</div><div>{field(block,true)}</div></>,true):row(block,field(block,false)))
        :mode==='inline'?pages(block=>row(block,<>{field(block,false)}{inLanguageScope(block.get('type'),scope)&&<div className="language-under">{field(block,true)}</div>}</>))
        :script(mode==='replace')}
    </div>}
  </div>
}
