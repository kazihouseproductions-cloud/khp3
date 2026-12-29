'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as Y from 'yjs'
import { Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, List as Bullets, ListOrdered, IndentDecrease, IndentIncrease, Undo2, Redo2, ChevronDown, CaseSensitive, Check } from 'lucide-react'
import { clipboardHTML, cutContent, documentContent, drawDocument, emptyParagraph, changeListDepth, formatRange, fromHTML, locate, paragraphText, plainContent, plainDocument, readDocumentDOM, spliceContent, writeDocument, type DocumentContent, type ListStyle, type Alignment } from './documentRichText'
import type { TreatmentRow } from './treatments'
import { writeField } from './treatments'

type Action = 'bold'|'italic'|'underline'|'uppercase'|'lowercase'|'align'|'size'|ListStyle|'indent'|'outdent'
type Format = {size:number; bold:boolean; italic:boolean; underline:boolean; align:Alignment; list:string}
const baseFormat:Format={size:16,bold:false,italic:false,underline:false,align:'left',list:''}
export type FormatTarget = { apply: (action: Action, value?: string)=>void; describe:()=>Format }
type Selected = { start: number; end: number }
type EditorProps = { row:TreatmentRow; name:string; label:string; placeholder:string; readOnly:boolean; target:RefObject<FormatTarget|null>; initial?:boolean }
export function selectedOffsets(host: HTMLElement): Selected|null {
  const sel=window.getSelection()
  if (!sel?.rangeCount || !host.contains(sel.anchorNode) || !host.contains(sel.focusNode)) return null
  const range=sel.getRangeAt(0)
  function offset(node: Node, at:number) {
    if (node===host) {
      if (at===0) return 0
      const prefix=document.createRange(); prefix.setStart(host,0); prefix.setEnd(host,at)
      return plainContent(readDocumentDOM(prefix.cloneContents())).length + Number(at<host.childNodes.length)
    }
    // Measure from a clone so marker labels, nested formats and empty paragraphs all share the same indices as Y.Text.
    const prefix=document.createRange(); prefix.setStart(host,0); prefix.setEnd(node,at)
    const fragment=prefix.cloneContents()
    return plainContent(readDocumentDOM(fragment)).length
  }
  const start=offset(range.startContainer,range.startOffset)
  return { start, end:range.collapsed ? start : offset(range.endContainer,range.endOffset) }
}
function selectOffsets(host: HTMLElement, content: DocumentContent, s: Selected) {
  function point(offset:number): [Node,number] {
    const {line,column}=locate(content,offset), block=host.childNodes[line] || host
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT)
    let n:Node|null, remaining=column
    while ((n=walker.nextNode())) { const length=n.textContent?.length || 0; if(remaining<=length) return [n,remaining]; remaining-=length }
    return [block,0]
  }
  const range=document.createRange()
  range.setStart(...point(s.start));range.setEnd(...point(s.end))
  const sel=window.getSelection();sel?.removeAllRanges();sel?.addRange(range)
}
function transformOffset(position:number,delta:Y.YTextEvent['delta']) {
  let prior=0, next=0
  for (const part of delta) {
    if (part.insert!=null) next+=typeof part.insert==='string'?part.insert.length:1
    if (part.delete) { if(position<prior+part.delete) return next; prior+=part.delete }
    if (part.retain) { if(position<prior+part.retain) return next+Math.max(0,position-prior); prior+=part.retain;next+=part.retain }
  }
  return next+Math.max(0,position-prior)
}
export function DocumentEditor({row,name,label,placeholder,readOnly,target,initial}:EditorProps) {
  const host=useRef<HTMLDivElement>(null), saved=useRef<Selected>({start:0,end:0}), local=useRef(false)
  const typedSize=useRef(16)
  function assignSize(node:HTMLElement){
    node.querySelectorAll<HTMLElement>('font[size="7"]:not([style*="font-size"])').forEach(el=>{el.style.fontSize=typedSize.current+'px'})
  }
  const shared=row.get(name)
  useEffect(()=>{if (!readOnly && !(shared instanceof Y.Text)) writeField(row,name,String(shared??''))},[row,name,shared,readOnly])
  useLayoutEffect(()=>{
    const node=host.current
    if (!node) return
    const content=shared instanceof Y.Text?documentContent(shared):plainDocument(String(shared??''))
    drawDocument(node,content)
    if (!(shared instanceof Y.Text)) return
    const update=(e:Y.YTextEvent)=>{
      if (local.current) return
      const previous=selectedOffsets(node), rows=documentContent(shared)
      drawDocument(node,rows)
      if (previous) {
        const selection={start:transformOffset(previous.start,e.delta),end:transformOffset(previous.end,e.delta)}
        selectOffsets(node,rows,selection);saved.current=selection
      }
    }
    shared.observe(update);return ()=>shared.unobserve(update)
  },[shared])
  function commit(rows:DocumentContent, selection?:Selected) {
    const node=host.current
    if (readOnly || !(shared instanceof Y.Text) || !node) return
    local.current=true
    try { writeDocument(shared,rows) } finally {local.current=false}
    if (selection) { drawDocument(node,rows); selectOffsets(node,rows,selection);saved.current=selection }
    node.dataset.empty=String(rows.length===1 && !rows[0].list && !rows[0].runs.length)
  }
  function apply(action:Action,value?:string) {
    const node=host.current
    if (!node || readOnly) return
    const rows=readDocumentDOM(node)
    const selection=selectedOffsets(node) || saved.current
    const needsRestore=document.activeElement!==node || !selectedOffsets(node)
    node.focus({preventScroll:true})
    if(needsRestore) {drawDocument(node,rows);selectOffsets(node,rows,selection)}
    if(action==='uppercase'||action==='lowercase'){
      let {start,end}=selection
      if(start===end){
        const word=[...plainContent(rows).matchAll(/[\p{L}\p{N}\p{M}'’-]+/gu)].find(m=>m.index!<=start&&m.index!+m[0].length>=start)
        if(!word)return
        start=word.index!;end=start+word[0].length
      }
      const part=cutContent(rows,start,end).map(p=>({...p,runs:p.runs.map(r=>({...r,insert:action==='uppercase'?r.insert.toLocaleUpperCase():r.insert.toLocaleLowerCase()}))}))
      commit(spliceContent(rows,start,end,part),{start,end:start+plainContent(part).length});return
    }
    if (['bold','italic','underline','size'].includes(action)) {
      if(selection.start!==selection.end){
        const mark=action==='size'?Number(value)||16:true
        commit(formatRange(rows,selection.start,selection.end,action,mark),selection);return
      }
      // Use native insertion formatting so typing with a collapsed selection inherits the requested format.
      if (action==='size') {
        typedSize.current=Number(value)||16
        document.execCommand('fontSize',false,'7')
        node.querySelectorAll<HTMLElement>('font[size="7"]').forEach(el=>{if(window.getSelection()?.containsNode(el,true))el.style.fontSize=typedSize.current+'px'})
        assignSize(node)
      } else document.execCommand(action)
      commit(readDocumentDOM(node)); saved.current=selectedOffsets(node)||selection; return
    }
    const a=locate(rows,selection.start), b=locate(rows,selection.end)
    const chunk=rows.slice(a.line, b.line+1-Number(b.column===0 && b.line>a.line))
    const removing=chunk.every(row=>row.list?.kind===action)
    for (const row of chunk) {
      if(action==='align'){row.align=value==='center'||value==='right'?value:'left'}
      else if (action==='indent' || action==='outdent') {
        if(row.list)row.list=changeListDepth(row.list,action==='indent'?1:-1)
      } else row.list=removing?undefined:{kind:action as ListStyle,depth:row.list?.depth || 0}
    }
    commit(rows,selection)
  }
  function describe():Format{
    const node=host.current
    if(!node)return baseFormat
    const selection=selectedOffsets(node)||saved.current,rows=readDocumentDOM(node)
    const first=locate(rows,selection.start), paragraph=rows[first.line]
    const list=paragraph.list?.kind||''
    if(selection.start===selection.end){
      const sel=window.getSelection(), focus=sel?.focusNode
      const element=focus && node.contains(focus)?(focus.nodeType===1?focus as HTMLElement:focus.parentElement):undefined
      if(element && node.contains(element)){
        const explicit=element.closest<HTMLElement>('[style*="font-size"]')
        const pending=document.queryCommandValue?.('fontSize')==='7'
        const size=!explicit&&pending?typedSize.current:Number.parseFloat(getComputedStyle(explicit||node).fontSize)||16
        return {size,bold:document.queryCommandState('bold'),italic:document.queryCommandState('italic'),
          underline:document.queryCommandState('underline'),align:paragraph.align||'left',list}
      }
    }
    const sample=cutContent(rows,selection.start,selection.end).flatMap(p=>p.runs.map(r=>r.attributes||{}))
    const size=Number(sample[0]?.size)||16
    return {size:sample.every(a=>(Number(a.size)||16)===size)?size:0,
      bold:sample.length>0&&sample.every(a=>a.bold),italic:sample.length>0&&sample.every(a=>a.italic),
      underline:sample.length>0&&sample.every(a=>a.underline),align:paragraph.align||'left',list}
  }
  const commands=useRef<FormatTarget>({apply,describe})
  commands.current.apply=apply;commands.current.describe=describe
  useEffect(()=>{
    const api=commands.current
    if(initial && !target.current) target.current=api
    return ()=>{if(target.current===api)target.current=null}
  },[initial,target])
  function insert(content:DocumentContent) {
    const node=host.current
    if (!node) return
    const selected=selectedOffsets(node)||saved.current, from=readDocumentDOM(node)
    const rows=spliceContent(from,selected.start,selected.end,content), cursor=selected.start+plainContent(content).length
    commit(rows,{start:cursor,end:cursor})
  }
  return <div ref={host} className="td-editable" data-reference-field={name} role="textbox" aria-multiline="true" aria-label={label} aria-readonly={readOnly}
    contentEditable={!readOnly} suppressContentEditableWarning spellCheck data-placeholder={placeholder}
    onFocus={()=>{target.current=commands.current}} onBlur={()=>{if(host.current)saved.current=selectedOffsets(host.current)||saved.current}}
    onInput={e=>{if(!readOnly){assignSize(e.currentTarget);commit(readDocumentDOM(e.currentTarget))}}}
    onKeyDown={e=>{
      if(readOnly || e.nativeEvent.isComposing) return
      const node=e.currentTarget, selected=selectedOffsets(node)
      if (!selected) return
      const rows=readDocumentDOM(node), at=locate(rows,selected.start), row=rows[at.line]
      if(e.key==='Tab' && row.list){e.preventDefault();apply(e.shiftKey?'outdent':'indent');return}
      if(e.key==='Enter' && !e.ctrlKey && !e.metaKey && !e.altKey){
        e.preventDefault()
        if(row.list && !paragraphText(row) && selected.end===selected.start){apply('outdent');return}
        insert([emptyParagraph(),{runs:[],list:row.list?{...row.list}:undefined,align:row.align}])
      }
    }}
    onPaste={e=>{
      if(readOnly)return
      e.preventDefault()
      const html=e.clipboardData.getData('text/html')
      insert(html?fromHTML(html):plainDocument(e.clipboardData.getData('text/plain')))
    }}
    onCopy={e=>{
      const selection=selectedOffsets(e.currentTarget)
      if(!selection || selection.start===selection.end)return
      const part=cutContent(readDocumentDOM(e.currentTarget),selection.start,selection.end)
      e.preventDefault();e.clipboardData.setData('text/plain',plainContent(part));e.clipboardData.setData('text/html',clipboardHTML(part))
    }}
    onDrop={e=>{e.preventDefault();if(!readOnly){const value=e.dataTransfer.getData('text/plain');if(value)insert(plainDocument(value))}}}/>
}
const pointSizes=[8,9,10,11,12,14,16,18,20,24,28,32,36,48,72]
const listOptions=[['bullet','Bulleted list',Bullets],['decimal','Numbered list',ListOrdered],['alpha','Alphabetical list',null]] as const
export function DocumentToolbar({target,undoManager}:{target:RefObject<FormatTarget|null>;undoManager?:Y.UndoManager|null}) {
  const toolbar=useRef<HTMLDivElement>(null),[format,setFormat]=useState<Format>(baseFormat),[menu,setMenu]=useState('')
  const [,invalidate]=useState(0)
  useEffect(()=>{
    if(!undoManager)return
    const update=()=>invalidate(n=>n+1)
    undoManager.on('stack-item-added',update);undoManager.on('stack-item-popped',update);undoManager.on('stack-cleared',update)
    return ()=>{undoManager.off('stack-item-added',update);undoManager.off('stack-item-popped',update);undoManager.off('stack-cleared',update)}
  },[undoManager])
  useEffect(()=>{
    const workspace=toolbar.current?.closest('.td-workspace')
    let frame=0
    const inspect=()=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        const next=target.current?.describe()
        if(next)setFormat(last=>last.size===next.size&&last.bold===next.bold&&last.italic===next.italic&&last.underline===next.underline&&last.align===next.align&&last.list===next.list?last:next)
      })
    }
    const selected=()=>{if(workspace?.contains(window.getSelection()?.anchorNode||null))inspect()}
    const dismiss=(e:PointerEvent)=>{if(!toolbar.current?.contains(e.target as Node))setMenu('')}
    document.addEventListener('selectionchange',selected);workspace?.addEventListener('input',inspect);workspace?.addEventListener('keyup',inspect)
    window.addEventListener('pointerdown',dismiss)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('selectionchange',selected);workspace?.removeEventListener('input',inspect);workspace?.removeEventListener('keyup',inspect);window.removeEventListener('pointerdown',dismiss)}
  },[target])
  function apply(key:Action,value?:string){target.current?.apply(key,value);setFormat(target.current?.describe()||baseFormat);setMenu('')}
  const choices=pointSizes.map(pt=>({px:Math.round(pt*4/3),pt}))
  if(format.size && !choices.some(size=>size.px===format.size))choices.push({px:format.size,pt:Math.round(format.size*.75*10)/10})
  choices.sort((a,b)=>a.pt-b.pt)
  return <div ref={toolbar} className="td-format" role="toolbar" aria-label="Document formatting" onKeyDown={e=>{if(e.key==='Escape'&&menu){setMenu('');toolbar.current?.querySelector<HTMLElement>('[aria-expanded=true]')?.focus()}}}>
    {undoManager&&<div className="td-format-group">
      <button type="button" title="Undo" aria-label="Undo" disabled={!undoManager.canUndo()} onMouseDown={e=>e.preventDefault()} onClick={()=>undoManager.undo()}><Undo2 size={15}/></button>
      <button type="button" title="Redo" aria-label="Redo" disabled={!undoManager.canRedo()} onMouseDown={e=>e.preventDefault()} onClick={()=>undoManager.redo()}><Redo2 size={15}/></button>
    </div>}
    <select aria-label="Font size" title="Font size" value={format.size} onChange={e=>apply('size',e.target.value)}>
      {!format.size&&<option value={0}>Mixed</option>}{choices.map(({px,pt})=><option key={px} value={px}>{pt} pt</option>)}
    </select>
    <div className="td-format-group">
      <button type="button" aria-label="Bold" title="Bold" aria-pressed={format.bold} onMouseDown={e=>e.preventDefault()} onClick={()=>apply('bold')}><Bold size={15}/></button>
      <button type="button" aria-label="Italic" title="Italic" aria-pressed={format.italic} onMouseDown={e=>e.preventDefault()} onClick={()=>apply('italic')}><Italic size={15}/></button>
      <button type="button" aria-label="Underline" title="Underline" aria-pressed={format.underline} onMouseDown={e=>e.preventDefault()} onClick={()=>apply('underline')}><Underline size={15}/></button>
      <div className="td-menu-wrap">
        <button type="button" aria-label="Change capitalization" title="Change capitalization" aria-expanded={menu==='text'} onMouseDown={e=>e.preventDefault()} onClick={()=>setMenu(menu==='text'?'':'text')}><CaseSensitive size={16}/><ChevronDown size={10}/></button>
        {menu==='text'&&<div className="td-menu td-format-menu" role="group" aria-label="Capitalization">
          <button onMouseDown={e=>e.preventDefault()} onClick={()=>apply('uppercase')}>UPPERCASE</button>
          <button onMouseDown={e=>e.preventDefault()} onClick={()=>apply('lowercase')}>lowercase</button>
        </div>}
      </div>
    </div>
    <div className="td-format-group">
      <div className="td-menu-wrap">
        <button type="button" aria-label="Paragraph alignment" title="Paragraph alignment" aria-expanded={menu==='align'} onMouseDown={e=>e.preventDefault()} onClick={()=>setMenu(menu==='align'?'':'align')}>
          {format.align==='center'?<AlignCenter size={15}/>:format.align==='right'?<AlignRight size={15}/>:<AlignLeft size={15}/>}<ChevronDown size={10}/>
        </button>
        {menu==='align'&&<div className="td-menu td-format-menu" role="group" aria-label="Paragraph alignment">
          {([['left',AlignLeft],['center',AlignCenter],['right',AlignRight]] as const).map(([a,Icon])=><button key={a} aria-pressed={format.align===a} onMouseDown={e=>e.preventDefault()} onClick={()=>apply('align',a)}><Icon size={14}/>{a==='center'?'Center':'Align '+a}</button>)}
        </div>}
      </div>
      <div className="td-menu-wrap">
        <button type="button" aria-label="List style" title="List style" aria-expanded={menu==='list'} onMouseDown={e=>e.preventDefault()} onClick={()=>setMenu(menu==='list'?'':'list')}><Bullets size={16}/><ChevronDown size={10}/></button>
        {menu==='list'&&<div className="td-menu td-format-menu" role="group" aria-label="List style">
          {listOptions.map(([key,label,Icon])=><button key={key} aria-label={label} aria-pressed={format.list===key} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(key)}>
            {Icon?<Icon size={15}/>:<span>A.</span>}{label}{format.list===key&&<Check size={13}/>}
          </button>)}
        </div>}
      </div>
      {format.list&&<><button title="Decrease list level" aria-label="Decrease list level" onMouseDown={e=>e.preventDefault()} onClick={()=>apply('outdent')}><IndentDecrease size={15}/></button>
        <button title="Increase list level" aria-label="Increase list level" onMouseDown={e=>e.preventDefault()} onClick={()=>apply('indent')}><IndentIncrease size={15}/></button></>}
    </div>
  </div>
}
