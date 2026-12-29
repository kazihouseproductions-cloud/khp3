'use client'

import { forwardRef, useId, useMemo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKey } from 'react'
import * as Y from 'yjs'
import {writingText,passageBlock} from './languageVersions'
import { addScene, blocksOf, insertAfterBlock, orderedBlocks, slotsOf, editorOrigin, makeBlock, paragraphTypes, setBlockType, type ScriptBlock } from './model'
import {atPoint,selectedTargets,wordAt,type PassageTarget} from './PassageActions'
import {applyDepartmentTags,onTagsApplied,type Tagger} from './tagger'
import {useScriptTagLinks} from './ScriptTagLinks'
import {renderMarkedRun,scriptMarks,tagVisible,type TagVisibility} from './scriptTags'
import {Bookmark} from 'lucide-react'
import './paper.css'
import './tagSpelling.css'
import {useOpenAsset} from './VisualDetails'
import {loadSpellBook,projectWords,markAcceptedSpellings,acceptedSpellingRanges,ignoredSpellingAt,spellingTokens,misspelt,type SpellBook} from './spelling'
import { listEntries, nameRange, normalizedName, removedEntries,normalizeElement,parseSceneHeading } from './catalog'

import {pageVariables} from './pageGeometry'
import { type PageAnchor } from './PageSetup'
import {screenplayLayout, type Entry,type LayoutRow,type SceneSpan} from './sceneLayout'
import {blockField,domIndex,domPoint,inkRect,paperRange} from './paperSelection'
import {openThreadRanges,readSpan,type FeedbackAnchor} from './feedback'
import {assetsOf,resolveAssetAnchor,type AssetAnchor} from './assets'
import {attributed,blockCuts,moveCut,recordCut,type Revision} from './revisions'
import {departmentColor} from './departmentColors'
import {visualInventory,assetsAt} from './visualAssets'
import { deleteSpan, elementKeys, returnElement, barePrefix, canStartHeading, fontStack, hasSlugPrefix, headingChoices, type SlugChoice } from './writing'

import { alternateSpeaker, applySpeechChoice, encloseNote, finishParenthetical, followingDialogue, speechHint, startParenthetical, type SpeechHint, type SpeechOption } from './speech'

type Choice = SlugChoice | SpeechOption
type Hint = { id: string; type: string; line: string; choices: Choice[]; index: number; category?: 'element' | 'character' | 'transition'; speech?: SpeechHint; caret: number }
type Mark = 'bold' | 'italic' | 'underline'
type Attrs = Record<string, unknown>
type Run = { insert: string; attributes?: Attrs }
type Person = { name: string; blockId?: string; clientId: string }
export type PaperHandle = {
  focusBlock: (id: string,start?:number,end?:number) => void
  changeType: (id: string, type: string) => void
  format: (mark: Mark) => void
  undo: () => void
  redo: () => void
  find: (query: string) => boolean
  lockPages: () => void
  print: () => void
}
export type DepartmentManuscript=(scene:SceneSpan)=>React.ReactNode
export type PaperProps = { language?:string; renderBoard?:(scene:DepartmentManuscript)=>React.ReactNode; typewriter: boolean; spelling: boolean; undoManager: Y.UndoManager | null; onNote:(id:string,threadId?:string)=>void; onSceneInfo?:(id:string)=>void; onOpenAsset?:(key:string,scene?:string)=>void; doc: Y.Doc; readOnly: boolean; activeId: string; onActive: (id: string) => void; zoom: number; showNumbers: boolean;navigationNumbers?:boolean; guessSpeaker: boolean; highlightProps?: boolean; showTags?:TagVisibility; tagger?:Tagger; selectedThread?: string|null; draftAnchor?:FeedbackAnchor|null; people?: Person[]; revisionColor?: string; revision?:Revision; feedbackVisible?:boolean; imageLinks?:boolean; appearanceAssetKey?:string; appearanceSceneId?:string }
type Caret = { id: string; headId?:string; anchor: Y.RelativePosition; head: Y.RelativePosition }
type RangeInBlock = { start: number; end: number }
const group = (type: string) => type.toLowerCase().replace(/[^a-z]/g, '')

const keyForRevision = (value?: string) => value && !['none', 'off', 'white', 'original'].includes(value.toLowerCase()) ? value : undefined

function domSelection(root: HTMLElement) {
  const sel = window.getSelection()
  if (!sel?.anchorNode || !sel.focusNode || !root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return null
  return { anchor: domIndex(root, sel.anchorNode, sel.anchorOffset), head: domIndex(root, sel.focusNode, sel.focusOffset) }
}
function rel(text: Y.Text, index: number) {
  return Y.createRelativePositionFromTypeIndex(text, Math.min(Math.max(index, 0), text.length), index === 0 ? 0 : -1)
}
function sliceRuns(text: Y.Text, from = 0, to = text.length): Run[] {
  let pos = 0
  const result: Run[] = []
  for (const run of text.toDelta() as Run[]) {
    const left = Math.max(0, from - pos), right = Math.min(run.insert.length, to - pos)
    if (right > left) result.push({ insert: run.insert.slice(left, right), attributes: run.attributes })
    pos += run.insert.length
    if (pos >= to) break
  }
  return result
}
function insertRuns(text: Y.Text, at: number, runs: Run[]) {
  for (const run of runs) { text.insert(at, run.insert, run.attributes ?? {}); at += run.insert.length }
}
function appendRuns(root: HTMLElement, text: Y.Text, block:ScriptBlock, appearanceKey?:string,showTags:TagVisibility=false) {
  const fragment = document.createDocumentFragment()
  const translated=!!Y.createRelativePositionFromTypeIndex(text,0).tname?.startsWith("translation:")
  const marks=translated?[]:scriptMarks(text.doc!,block.get('id'),block.get('type'),showTags,appearanceKey).runs
  let offset=0
  for (const run of text.toDelta() as Run[]) {
    const tags=translated?Object.entries(run.attributes||{}).filter(([k])=>k.startsWith('assetTag:')&&tagVisible(showTags,k.slice(9))):[]
    const matches=tags.flatMap(([k,name])=>[...visualInventory(text.doc!).items.values()].filter(item=>item.category===k.slice(9)&&normalizedName(item.name)===normalizedName(String(name))))
    const shown=matches.length?[{start:offset,end:offset+run.insert.length,lookup:false,key:matches[0].key,keys:matches.map(m=>m.key),kind:'other',color:departmentColor(text.doc!,matches[0].category),label:matches.map(m=>m.name).join(' / ')}]:marks
    const content=shown.length?renderMarkedRun(run.insert,offset,shown):document.createTextNode(run.insert)
    offset+=run.insert.length
    const attrs = run.attributes
    if (!attrs?.bold && !attrs?.italic && !attrs?.underline && !attrs?.revisionColor && !attrs?.highlight) {
      fragment.append(content); continue
    }
    const span = document.createElement('span')
    if (/^#[0-9a-f]{6}$/i.test(String(attrs.highlight || ''))) { span.style.backgroundColor = String(attrs.highlight); span.dataset.highlight = 'true' }
    if (attrs.bold) span.style.fontWeight = 'bold'
    if (attrs.italic) span.style.fontStyle = 'italic'
    if (attrs.underline) span.style.textDecoration = 'underline'
    if (attrs.revisionColor) {
      const color = String(attrs.revisionColor)
      span.dataset.revision = color
      span.title = attrs.revisionAuthor ? 'Added by '+attrs.revisionAuthor : 'Revised text'
      if (/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(color)) span.style.color = color
    }
    span.appendChild(content)
    fragment.append(span)
  }
  // An empty text node gives the browser a valid zero-offset selection target.
  if (!fragment.firstChild) fragment.append(document.createTextNode(''))
  // Give the caret a visible line after a terminal soft break.
  if (text.toString().endsWith('\n')) fragment.append(document.createElement('br'))
  root.replaceChildren(fragment)
  markAcceptedSpellings(root,block)
  for(const cut of blockCuts(block).reverse()){
    const ghost=document.createElement('span')
    ghost.contentEditable='false';ghost.dataset.revision=cut.color;ghost.dataset.cut=cut.body
    ghost.title='Removed by '+cut.name;ghost.setAttribute('aria-label','Removed by '+cut.name+': '+cut.body)
    ghost.style.color=cut.color
    const range=document.createRange()
    range.setStart(...domPoint(root,cut.offset));range.collapse(true);range.insertNode(ghost)
  }
}

type RowProps = { showTags?:TagVisibility;spellSignature:string;appearanceKey?:string; appearanceSignature?:string; spelling:boolean; bookmarked:boolean; entry: Entry; readOnly: boolean; numbered: boolean; occupants: Person[]; composing: React.RefObject<Set<string>>; menu: Hint | null; choose: (choice: Choice) => void }
function Paragraph({ showTags,spellSignature,appearanceKey,appearanceSignature,entry, spelling, bookmarked, readOnly, numbered, occupants, composing, menu, choose }: RowProps) {
  const listId=useId()
  const output = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!menu || menu.index < 0 || !list.current) return
    const option = list.current.children[menu.index] as HTMLElement | undefined
    if (!option) return
    const top = option.offsetTop, bottom = top + option.offsetHeight
    if (top < list.current.scrollTop) list.current.scrollTop = top
    else if (bottom > list.current.scrollTop + list.current.clientHeight) list.current.scrollTop = bottom - list.current.clientHeight
  }, [menu])
  const { text, id, type } = entry
  useLayoutEffect(() => {
    function draw() {
      const el=output.current
      if(!el||composing.current.has(id))return
      const selection=window.getSelection()
      // Painting new tags replaces the text nodes. Preserve either end of a native
      // selection that touches this paragraph, including a range crossing paragraphs.
      const a=selection?.anchorNode,h=selection?.focusNode
      const aInside=!!a&&el.contains(a),hInside=!!h&&el.contains(h)
      const aOffset=aInside?domIndex(el,a!,selection!.anchorOffset):selection?.anchorOffset??0
      const hOffset=hInside?domIndex(el,h!,selection!.focusOffset):selection?.focusOffset??0
      appendRuns(el,text,entry.block,appearanceKey,showTags)
      if(selection&&a&&h&&(aInside||hInside)){
        const left=aInside?domPoint(el,aOffset):[a,aOffset] as const
        const right=hInside?domPoint(el,hOffset):[h,hOffset] as const
        selection.setBaseAndExtent(left[0],left[1],right[0],right[1])
      }
    }
    const cuts=text.doc!.getMap('revisionCuts')
    const onCut=(event:Y.YMapEvent<unknown>)=>{for(const [key,change] of event.changes.keys){if((cuts.get(key) as {block?:string}|undefined)?.block===id || change.oldValue?.block===id){draw();break}}}
    draw(); text.observe(draw);cuts.observe(onCut)
    return () => {text.unobserve(draw);cuts.unobserve(onCut)}
  }, [text, id, composing, appearanceKey, appearanceSignature,showTags,spelling,spellSignature])
  const alignment = String(entry.block.get('alignment') || '').toLowerCase()
  const style = entry.style
  const display: CSSProperties | undefined = style && { fontFamily: fontStack(style.font), fontSize: (style.size / 12) + 'em',
    fontWeight: style.bold ? 'bold' : 'normal', fontStyle: style.italic ? 'italic' : 'normal',
    textDecoration: style.underline ? 'underline' : undefined, textTransform: style.caps ? 'uppercase' : 'none', lineHeight: 'var(--script-leading,1.18)' }
  return <div className={'sp-paragraph sp-' + group(type)} style={alignment === 'left' || alignment === 'right' || alignment === 'center' ? { textAlign: alignment } : undefined} data-block-row={id}>
    {bookmarked && <div className="paper-markers" contentEditable={false}>
      {readOnly?<span title="Bookmarked passage" aria-label="Bookmarked passage"><Bookmark size={14} fill="currentColor" aria-hidden/></span>:
        <button type="button" title="Remove bookmark" aria-label="Remove this paragraph’s bookmark" onMouseDown={e=>e.preventDefault()} onClick={e=>{e.stopPropagation();const doc=text.doc!;doc.transact(()=>doc.getMap('bookmarks').delete(id),editorOrigin)}}><Bookmark size={14} fill="currentColor" aria-hidden/></button>}
    </div>}
    {numbered && entry.number && <span contentEditable={false} className="sp-scene-number" aria-hidden="true">{entry.number}</span>}
    <div ref={output} data-block={id} data-element={type} role="textbox" aria-multiline="true" aria-readonly={readOnly} tabIndex={-1} aria-label={type} spellCheck={spelling && !readOnly} autoCapitalize="off" className="sp-editable" style={display} aria-controls={menu ? listId : undefined} aria-activedescendant={menu && menu.index >= 0 ? listId + '-' + menu.index : undefined} />
    {menu && <div ref={list} contentEditable={false} className="heading-menu" id={listId} role="listbox" aria-label={menu.speech ? (type === 'Parenthetical' ? 'Character extensions and parentheticals' : 'Character extensions') : menu.category ? menu.category + ' choices' : 'Scene heading suggestions'}>
      {menu.choices.map((choice, i) => <button key={choice.value} type="button" role="option" tabIndex={-1}
        id={listId + '-' + i} aria-selected={menu.index === i} onPointerDown={e => { e.stopPropagation(); e.preventDefault() }}
        onClick={() => choose(choice)}>{'kind' in choice ? <><strong>({choice.value})</strong><small>{choice.label}</small></> : choice.label}</button>)}
    </div>}
    {occupants.length > 0 && <span contentEditable={false} className="sp-collaborators" title={occupants.map(p => p.name).join(', ')}>{occupants.map(p => p.name).join(', ')}</span>}
  </div>
}

export function ManuscriptRows({rows,paragraph}:{rows:LayoutRow[];paragraph:(entry:Entry)=>React.ReactNode}){
  return <>{rows.map(row=>'entry' in row?paragraph(row.entry):<div key={row.key} className="sp-dual" aria-label="Dual dialogue">{row.columns.map((col,side)=><div key={side} className="sp-dual-column">{col.map(paragraph)}</div>)}</div>)}</>
}

export function ReadingParagraph({entry}:{entry:Entry}){
  const composing=useRef(new Set<string>())
  return <Paragraph entry={entry} readOnly numbered spelling={false} spellSignature="" bookmarked={false} occupants={[]} composing={composing} menu={null} choose={()=>{}}/>
}

// Departments uses the same paragraph renderer, element rules and manuscript margins as the writing page.
export function SceneManuscript({doc,scene,showTags=false,onInspect,onOpenScript}:{doc:Y.Doc;scene:SceneSpan;showTags?:TagVisibility;onInspect:()=>void;onOpenScript:(block:string)=>void}){
  const composing=useRef(new Set<string>()),open=useOpenAsset(),numbered=doc.getMap('meta').get('sceneNumbers')!==false
  const links=useScriptTagLinks(doc,showTags,open)
  function field(target:EventTarget){return (target as HTMLElement).closest<HTMLElement>('[data-block]')}
  return <div className="sp-sheet dept-manuscript" aria-label={'Script for scene '+(scene.number||scene.heading)}
    onClick={e=>{if(e.detail>1||window.getSelection()?.isCollapsed===false)return;const el=field(e.target);if(!el)return
      if(el.dataset.element==='Scene Heading')onInspect()
      else{const ink=(e.target as HTMLElement).closest<HTMLElement>('[data-asset-key]');if(ink)links.activate(ink,scene.id)}}}
    onDoubleClick={e=>{const id=field(e.target)?.dataset.block;if(id)onOpenScript(id)}}
    onKeyDown={e=>{if(e.key==='Enter'&&e.target===e.currentTarget){e.preventDefault();onInspect()}}} tabIndex={0}>
    <div className="sp-manuscript"><ManuscriptRows rows={scene.rows} paragraph={entry=><Paragraph key={entry.id} entry={entry} spellSignature="" appearanceSignature={scriptMarks(doc,entry.id,entry.type,showTags).signature} showTags={showTags}
      readOnly numbered={numbered} spelling={false} bookmarked={doc.getMap('bookmarks').has(entry.id)} occupants={[]} composing={composing} menu={null} choose={()=>{}}/>}/></div>{links.popup}
  </div>
}

const Paper = forwardRef<PaperHandle, PaperProps>(function Paper({ doc, language, renderBoard, typewriter, spelling, undoManager, onNote, onSceneInfo,onOpenAsset, readOnly:documentReadOnly, activeId, onActive, zoom, showNumbers, navigationNumbers=false, guessSpeaker, highlightProps, showTags=highlightProps||false,tagger,selectedThread, draftAnchor, people = [], revisionColor, revision, feedbackVisible=true,appearanceAssetKey,appearanceSceneId }, ref) {
  const asText=(block:ScriptBlock)=>writingText(block,language)
  const passage=(block:ScriptBlock)=>passageBlock(block,asText(block))
  const tagging=!!tagger&&!documentReadOnly,readOnly=documentReadOnly||tagging
  const [recentTags,setRecentTags]=useState<AssetAnchor[]>([])
  const [dragPaint,repaintAfterDrag]=useReducer(n=>n+1,0)
  const nativeDragInput=useRef(false)

  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined
    setRecentTags([])
    const stop=onTagsApplied(doc,anchors=>{
      clearTimeout(timer);setRecentTags(anchors)
      timer=setTimeout(()=>setRecentTags([]),950)
    })
    return ()=>{stop();clearTimeout(timer)}
  },[doc])
  const stroke=useRef<{id:number;x:number;y:number;field:HTMLElement}|null>(null)
  const contextOpenAsset=useOpenAsset(),openAsset=onOpenAsset||contextOpenAsset,[spellBook,setSpellBook]=useState<SpellBook|null>(null)
  const links=useScriptTagLinks(doc,showTags,openAsset)
  const spellNames=projectWords(doc)
  useEffect(()=>{let active=true;if(spelling&&!readOnly)void loadSpellBook().then(book=>{if(active)setSpellBook(book)});return()=>{active=false}},[spelling,readOnly])
  const openAt=(id:string,at:number)=>{
    const matches=assetsAt(doc,id,at),a=matches.find(item=>tagVisible(showTags,item.category))||matches[0]
    if(!a||(!onOpenAsset&&!host.current?.closest('.working-paper')))return false
    openAsset(a.key,assetsOf(doc).byBlock.get(id));return true
  }
  const array = blocksOf(doc)
  const host = useRef<HTMLDivElement>(null)
  const saved = useRef<Caret | null>(null)
  const pending = useRef(false)
  const reflowFocus = useRef(false)
  const composing = useRef(new Set<string>())
  const marks = useRef<{ id: string; attrs: Attrs } | null>(null)
  const lastFind = useRef({ query: '', id: '', start: -1 })
  const [version, refresh] = useReducer(x => x + 1, 0)
  const [width, setWidth] = useState(0)
  const [menu, setMenu] = useState<Hint | null>(null)
  const guessed = useRef<{id:string;name:string} | null>(null)
  const actualZoom = !zoom ? 1 : zoom > 4 ? zoom / 100 : zoom
  const multiplier = Math.max(0.55, Math.min(2.5, actualZoom))
  const sheetWidth = (width ? Math.min(816, width) : 816) * multiplier
  const rows = orderedBlocks(doc)
  const lookup = (id: string) => array.toArray().find(b => b.get('id') === id)
  const field = (id: string) => host.current?.querySelector<HTMLElement>(`[data-block="${CSS.escape(id)}"]`) ?? null
  function fieldOf(target: EventTarget | null) {
    if(!(target instanceof Element) || !host.current?.contains(target) || target.closest('[data-board-ui]'))return null
    const selection=window.getSelection()
    if(target.closest('.sp-pages') && selection?.focusNode && host.current.contains(selection.focusNode)) {
      const selected=blockField(selection.focusNode)
      if(selected && (target.classList.contains('sp-pages') || selected===target || target.contains(selected)))return selected
    }
    return target.closest<HTMLElement>('[data-block]')
  }
  function isManuscriptSurface(target:EventTarget|null){
    return target instanceof Element&&!!target.closest('.sp-pages')&&!target.closest('[data-board-ui]')
  }
  function isManuscriptDragInput(event:InputEvent){
    return (event.inputType==='deleteByDrag'||event.inputType==='insertFromDrop')&&isManuscriptSurface(event.target)
  }
  const meta = doc.getMap('meta')
  const {pages, labels, a4,sceneFor,scenes} = screenplayLayout(doc,language?asText:undefined)
  const displayNumbers=useMemo(()=>navigationNumbers?new Map(scenes.map((s,i)=>[s.id,s.number||String(i+1)])):null,[navigationNumbers,scenes])
  const contextKey=(block:string)=>!appearanceSceneId||sceneFor.get(block)===appearanceSceneId?appearanceAssetKey:undefined
  function lockPages() {
    if (readOnly || meta.has('lockedPages')) return
    const anchors: PageAnchor = {}
    pages.forEach((page, i) => page.forEach(r => {
      for (const e of 'entry' in r ? [r.entry] : r.columns.flat()) anchors[e.id] = i + 1
    }))
    meta.set('lockedPages', anchors)
  }
  const title = String(meta.get('title') || '')
  const author = String(meta.get('author') || '')

  const select = useCallback((id: string, anchor: number, head = anchor) => {
    const block = blocksOf(doc).toArray().find(b => b.get('id') === id)
    if (!block) return
    const text = asText(block)
    saved.current = { id, anchor: rel(text, anchor), head: rel(text, head) }
    pending.current = true
  }, [doc])
  const restore = useCallback(() => {
    if (!pending.current || !saved.current || composing.current.size) return
    const { id, headId, anchor, head } = saved.current
    const dest = host.current?.querySelector<HTMLElement>(`[data-block="${CSS.escape(id)}"]`)
    const tail=headId ? host.current?.querySelector<HTMLElement>(`[data-block="${CSS.escape(headId)}"]`) : dest
    if (!dest || !tail) return
    const a = Y.createAbsolutePositionFromRelativePosition(anchor, doc), h = Y.createAbsolutePositionFromRelativePosition(head, doc)
    if (!a || !h) { pending.current = false; return }
    const sel = window.getSelection()
    const editor=dest.closest<HTMLElement>('.sp-pages') || dest
    editor.focus({preventScroll:true})
    if (sel) sel.setBaseAndExtent(...domPoint(dest, a.index), ...domPoint(tail, h.index))
    pending.current = false
    if (sel?.rangeCount && sel.isCollapsed && host.current?.contains(dest)) {
      const scroller = host.current.closest<HTMLElement>('.dept-scroll,.canvas')
      if (scroller && scroller.scrollHeight > scroller.clientHeight && sel.getRangeAt(0).getBoundingClientRect) {
        const caret = sel.getRangeAt(0).getBoundingClientRect(), viewport = scroller.getBoundingClientRect()
        if (caret.height > 0 && viewport.height > 0) {
          if (typewriter) scroller.scrollTop += caret.top - viewport.top - viewport.height * .44
          else if (caret.bottom > viewport.bottom - 12) scroller.scrollTop += caret.bottom - viewport.bottom + 12
          if (!typewriter && caret.top < viewport.top + 12) scroller.scrollTop -= viewport.top - caret.top + 12
        }
      }
    }
  }, [doc, typewriter])
  const remember = useCallback(() => {
    const root=host.current, sel=window.getSelection()
    if(!root || pending.current || composing.current.size || !root.contains(document.activeElement) || !sel?.rangeCount || !sel.anchorNode || !sel.focusNode)return
    const r=paperRange(root,sel.getRangeAt(0))
    if(!r)return
    const reverse=sel.anchorNode!==sel.getRangeAt(0).startContainer || sel.anchorOffset!==sel.getRangeAt(0).startOffset
    const [a,b]=reverse?[r.b,r.a]:[r.a,r.b], first=lookup(a.dataset.block!), last=lookup(b.dataset.block!)
    if(!first||!last)return
    saved.current={id:a.dataset.block!,headId:b.dataset.block!,anchor:rel(asText(first),reverse?r.end:r.start),head:rel(asText(last),reverse?r.start:r.end)}
  }, [doc])
  const pendingNames=useRef(new Set<string>())
  function commitName(id:string){
    if(readOnly||!pendingNames.current.delete(id)||composing.current.has(id))return
    const block=lookup(id)
    if(block)normalizeElement(passage(block))
  }
  const onActiveRef=useRef(onActive), currentIdRef=useRef(activeId)
  onActiveRef.current=onActive;currentIdRef.current=activeId
  useLayoutEffect(() => {
    const activeCompositions = composing.current
    let previousField: HTMLElement | null = null
    const before = () => {
      if(host.current?.dataset.tagger||document.activeElement?.closest('[data-board-ui]')){previousField=null;return}
      remember()
      previousField = host.current?.contains(document.activeElement) ? blockField(window.getSelection()?.anchorNode || null) : null
    }
    const changed = () => {
      if (previousField?.dataset.block && saved.current) pending.current = true
      reflowFocus.current = Boolean(previousField?.dataset.block)
      restore()
      refresh()
    }
    const slots = slotsOf(doc)
    const inkMaps=['learnedSpelling','ignoredSpellingOccurrences','propMentions','propNames','propTerms','propSceneVariants','propSceneLinks','propSceneExcluded','sceneCast','excludedHeadingLocations','departmentNames','departmentColors','removedDepartments'].map(name=>doc.getMap(name))
    const tagRows=doc.getArray('breakdownTags')
    inkMaps.forEach(map=>map.observe(changed))
    tagRows.observeDeep(changed)
    slots.observe(changed)
    array.observeDeep(changed)
    doc.on('beforeTransaction', before)
    const changedSelection=()=>{
      remember()
      const root=host.current,sel=window.getSelection()
      if(!root?.contains(document.activeElement) || !sel?.focusNode || !root.contains(sel.focusNode))return
      const id=blockField(sel.focusNode)?.dataset.block
      if(id && id!==currentIdRef.current){const previous=currentIdRef.current;currentIdRef.current=id;if(sel.isCollapsed)commitName(previous);onActiveRef.current(id)}
    }
    document.addEventListener('selectionchange', changedSelection)
    return () => {
      inkMaps.forEach(map=>map.unobserve(changed));tagRows.unobserveDeep(changed)
      slots.unobserve(changed); array.unobserveDeep(changed); doc.off('beforeTransaction', before)
      document.removeEventListener('selectionchange', changedSelection)
      saved.current = null; pending.current = false; marks.current = null; activeCompositions.clear()
    }
  }, [array, doc, remember, restore])
  useLayoutEffect(() => {
    // Pagination can remount a focused paragraph in another sheet after the transaction.
    // Its next DOM node must recover the same relative selection when React commits.
    if (reflowFocus.current && document.activeElement === document.body && saved.current) pending.current = true
    reflowFocus.current = false
    restore()
  }, [restore, version, dragPaint])
  useLayoutEffect(() => {
    if (!host.current) return
    setWidth(host.current.clientWidth)
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(host.current)
    return () => ro.disconnect()
  }, [])

  function rangeFor(el: HTMLElement, text: Y.Text): RangeInBlock {
    const selection = domSelection(el)
    if (selection) return { start: Math.min(selection.anchor, selection.head), end: Math.max(selection.anchor, selection.head) }
    const previous = saved.current
    if (previous && previous.id === el.dataset.block) {
      const a = Y.createAbsolutePositionFromRelativePosition(previous.anchor, doc)?.index ?? text.length
      const h = Y.createAbsolutePositionFromRelativePosition(previous.head, doc)?.index ?? a
      return { start: Math.min(a, h), end: Math.max(a, h) }
    }
    return { start: text.length, end: text.length }
  }
  // A selection spanning editing hosts belongs to the manuscript, not the active field.
  function selectedPassage() {
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    const range = sel.getRangeAt(0)
    const span=host.current && paperRange(host.current,range)
    if(!span || span.a===span.b)return
    const all=orderedBlocks(doc), left=all.findIndex(b=>b.get('id')===span.a.dataset.block), right=all.findIndex(b=>b.get('id')===span.b.dataset.block)
    if(left<0 || right<left)return
    return {blocks:all.slice(left,right+1),start:span.start,end:span.end}
  }
  function replacePassage(value: string, throughEnter = false, soft = false) {
    const span = selectedPassage()
    if (!span || readOnly) return false
    const [first] = span.blocks, last = span.blocks[span.blocks.length - 1], text = asText(first)
    if(language){
      const translated=span.blocks.filter(b=>asText(b)!==b.get('text'))
      if(translated.length&&translated.length!==span.blocks.length)return true
      doc.transact(()=>{
        for(const [i,b] of span.blocks.entries()){
          const t=asText(b),start=i===0?span.start:0,end=b===last?span.end:t.length
          if(end>start){if(revision)recordCut(passage(b),start,end,revision);t.delete(start,end-start)}
        }
        if(value)edit(first.get('id'),value,{start:span.start,end:span.start},throughEnter,false,soft)
        else select(first.get('id'),span.start)
      },editorOrigin)
      restore();return true
    }
    const lastType = last.get('type')
    undoManager?.stopCapturing()
    doc.transact(() => {
      const preserved=span.blocks.slice(1).flatMap(b=>blockCuts(b).map(c=>({cut:c,at:span.start+(b===last?Math.max(0,c.offset-span.end):0)})))
      if(revision)recordCut(passage(first),span.start,text.length,revision,span.blocks.map((b,i)=>asText(b).toString().slice(i===0?span.start:0,b===last?span.end:undefined)).join('\n'))
      const tail = sliceRuns(asText(last), span.end)
      text.delete(span.start, text.length - span.start)
      insertRuns(text, span.start, tail)
      for(const {cut,at} of preserved)moveCut(cut,passage(first),at)
      const removeIds = new Set(span.blocks.slice(1))
      const raw = array.toArray()
      for (let i = raw.length - 1; i >= 0; i--) if (removeIds.has(raw[i])) array.delete(i, 1)
      if (span.start === 0 && !value && tail.length) first.set('type', lastType)
      select(first.get('id'), span.start)
      if (value) edit(first.get('id'), value, { start: span.start, end: span.start }, throughEnter, false, soft)
    }, editorOrigin)
    undoManager?.stopCapturing()
    if (!value || soft || !value.includes('\n')) onActive(first.get('id'))
    setMenu(null); restore()
    return true
  }
  function copyPassage(e: React.ClipboardEvent<HTMLDivElement>, cut: boolean) {
    if((e.target as Element).closest('[data-board-ui]'))return
    const span = selectedPassage()
    if (!span) return
    const parts = span.blocks.map((b, i) => {
      const text = asText(b)
      return { type: b.get('type'), runs: sliceRuns(text, i === 0 ? span.start : 0, i + 1 === span.blocks.length ? span.end : text.length) }
    })
    e.preventDefault()
    e.clipboardData.setData('text/plain', parts.map(p => p.runs.map(r => r.insert).join('')).join('\n'))
    e.clipboardData.setData('application/x-cutroom-paragraphs', JSON.stringify(parts))
    if (cut && !readOnly) replacePassage('')
  }
  function paste(e: React.ClipboardEvent<HTMLDivElement>) {
    const active = fieldOf(e.target)?.dataset.block
    if (!active || readOnly) return
    e.preventDefault()
    const plain = e.clipboardData.getData('text/plain'), rich = e.clipboardData.getData('application/x-cutroom-paragraphs')
    if (!rich) { if (!replacePassage(plain)) edit(active, plain); return }
    let parts: {type: string; runs: Run[]}[]
    try {
      parts = JSON.parse(rich)
      if (!Array.isArray(parts) || !parts.length || !parts.every(p => typeof p.type === 'string' && Array.isArray(p.runs) && p.runs.every(r => typeof r.insert === 'string' && (!r.attributes || typeof r.attributes === 'object')))) throw Error()
    } catch { if (!replacePassage(plain)) edit(active, plain); return }
    const span = selectedPassage(), block = span?.blocks[0] || lookup(active), el = block && field(block.get('id'))
    if (!block || !el) return
    const range = span ? {start:span.start,end:span.start} : rangeFor(el, asText(block))
    undoManager?.stopCapturing()
    doc.transact(() => {
      if (span) replacePassage('')
      const body = asText(block), tail = sliceRuns(body, range.end)
      const shifted=blockCuts(passage(block)).filter(c=>c.offset>range.end)
      if(!span&&revision&&range.end>range.start)recordCut(passage(block),range.start,range.end,revision)
      body.delete(range.start, body.length - range.start)
      let target = block
      for (const [i, p] of parts.entries()) {
        if (i) { const next = makeBlock(p.type); insertAfterBlock(doc, target, next); target = next }
        else if (!range.start) target.set('type', p.type)
        insertRuns(asText(target), asText(target).length, p.runs.map(r=>({...r,attributes:attributed(r.attributes,revision)})))
      }
      const at = asText(target).length
      insertRuns(asText(target), at, tail)
      for(const cut of shifted)moveCut(cut,target,at+cut.offset-range.end)
      select(target.get('id'), at); onActive(target.get('id'))
    }, editorOrigin)
    undoManager?.stopCapturing(); setMenu(null); restore()
  }
  function updateMenu(block: ScriptBlock, caret: number, explicit = false) {
    const text = asText(block), line = text.toString(), type = block.get('type')
    const speech = speechHint(doc, block, caret)
    let choices: Choice[] = speech?.choices ?? (caret === text.length ? headingChoices(doc, block) : [])
    let category: Hint['category']
    if (!speech && caret === text.length && (line.trim() || explicit)) {
      const prefix = line.trim().toUpperCase()
      if (type === 'Character' && !line.includes('(')) {
        const hidden = removedEntries(doc, 'Character')
        const names = [...listEntries(doc, 'Character').values(), ...((doc.getMap('meta').get('fdxList.Character') as string[]) || []),
          ...orderedBlocks(doc).filter(other => other !== block && other.get('type') === 'Character').map(row => asText(row).toString())]
        const unique = [...new Set(names.map(s => normalizedName(nameRange(s, 'Character').name)))];
        choices = unique.filter(s => s && !hidden.has(s) && s !== prefix && s.startsWith(prefix)).slice(0,12).map(value => ({value,label:value,start:0}))
        category = 'character'
      } else if (type === 'Transition') {
        const names = ['CUT TO:', 'DISSOLVE TO:', 'FADE OUT.', 'FADE TO BLACK.', 'MATCH CUT TO:', 'SMASH CUT TO:', 'FADE IN:',
          ...orderedBlocks(doc).filter(b => b !== block && b.get('type') === type).map(b => asText(b).toString().trim().toUpperCase())]
        choices = [...new Set(names)].filter(s => s && s !== prefix && s.startsWith(prefix)).slice(0,12).map(value => ({value,label:value,start:0}))
        category = 'transition'
      }
    }
    if (explicit && !line && !choices.length) {
      choices = paragraphTypes.map(value => ({label:value, value, start:0})); category = 'element'
    }
    setMenu(!readOnly && choices.length ? { id:block.get('id'), type, line, choices, index: speech?.query || explicit ? 0 : -1, caret, speech, category } : null)
    return choices.length > 0
  }
  function speechEdit(action: () => { block: ScriptBlock; caret: number } | undefined) {
    if (readOnly) return
    let nextId = ''
    undoManager?.stopCapturing()
    doc.transact(() => {
      const result = action()
      if (result) {
        nextId = result.block.get('id')
        select(nextId, result.caret)
      }
    }, editorOrigin)
    undoManager?.stopCapturing()
    setMenu(null); guessed.current = null
    if (nextId) { onActive(nextId); restore() }
  }
  function acceptChoice(id: string, choice: Choice) {
    const block = lookup(id)
    if (!block || !menu || menu.id !== id || block.get('type') !== menu.type || asText(block).toString() !== menu.line || readOnly) return
    if (menu.category === 'element') { changeType(id, choice.value); return }
    if (menu.category === 'character' || menu.category === 'transition') {
      doc.transact(() => {
        const text = asText(block), line = text.toString()
        if (choice.value.toUpperCase().startsWith(line.toUpperCase())) text.insert(text.length, choice.value.slice(line.length),attributed({},revision))
        else { if(revision)recordCut(passage(block),0,text.length,revision);text.delete(0,text.length); text.insert(0,choice.value,attributed({},revision)) }
        normalizeElement(passage(block))
        const next = returnElement(doc,block.get('type'))
        if (next === 'Dialogue') speechEdit(() => ({block:followingDialogue(doc,block),caret:0}))
        else { const added = makeBlock(next); insertAfterBlock(doc,block,added); select(added.get('id'),0); onActive(added.get('id')) }
      },editorOrigin)
      setMenu(null); restore(); return
    }
    if ('kind' in choice) {
      const hint = menu.speech
      if (hint) speechEdit(() => applySpeechChoice(doc, block, hint, choice,revision,asText,!!language))
    } else edit(id, choice.value, { start: choice.start, end: asText(block).length })
  }
  function changeType(id: string, type: string) {
    const block = lookup(id)
    if (readOnly || !block) return
    speechEdit(() => {
      setBlockType(doc, id, type)
      normalizeElement(passage(block))
      if (type === 'Parenthetical') encloseNote(asText(block),revision)
      return { block, caret: type === 'Parenthetical' ? asText(block).length - 1 : 0 }
    })
  }
  function isSelectedGuess(id: string, text: Y.Text, start: number, end: number) {
    return guessed.current?.id === id && guessed.current.name === text.toString() && start === 0 && end === text.length
  }
  function edit(id: string, value: string, range?: RangeInBlock, throughEnter = false, typing = false, soft = false) {
    if (readOnly) return
    const block = lookup(id), el = field(id)
    if (!el || !block) return
    pendingNames.current.add(id)
    const text = asText(block), type = block.get('type')
    let { start, end } = range ?? rangeFor(el, text)
    if (isSelectedGuess(id, text, start, end) && (throughEnter || typing && value === '(')) start = end
    guessed.current = null
    const visibleSpeech = menu?.id === id && menu.type === type && menu.line === text.toString() && menu.caret === start && start === end ? menu.speech : undefined
    if (throughEnter && visibleSpeech && menu && (menu.index >= 0 || visibleSpeech.query)) {
      acceptChoice(id, menu.choices[Math.max(0, menu.index)]); return
    }
    if (throughEnter && type === 'Parenthetical' && returnElement(doc, type) === 'Dialogue') {
      speechEdit(() => ({ block: finishParenthetical(doc, block,revision,asText,!!language), caret: 0 })); return
    }
    if (typing && value === ')' && start === end && text.toString()[start] === ')' && ['Character','Dialogue','Parenthetical'].includes(type)) {
      const exact = visibleSpeech?.choices.find(c => c.kind === 'extension' && c.value.replace(/[.']/g, '').toLowerCase() === visibleSpeech.query)
      if (exact) { acceptChoice(id, exact); return }
      select(id, start + 1); restore(); setMenu(null); return
    }
    // An unlisted cue extension is still ordinary screenplay text. Keep its closing
    // parenthesis on the cue when Return is pressed from inside the auto-created pair.
    if (throughEnter && start === end && type === 'Character' && text.toString().slice(start) === ')') {
      if (text.toString()[start - 1] === '(') {
        const first = text.toString().slice(0, start - 1).trimEnd().length
        start = first; end = text.length
      } else start = end = text.length
    }
    const pair = typing && value === '(' && start === end && (type === 'Dialogue' ||
      type === 'Character' && !!text.toString().slice(0,start).trim() ||
      type === 'Parenthetical' && !text.length)
    const makeNote = pair && type === 'Dialogue' && !text.length
    const prefix = barePrefix(text.toString())
    if (value === ' ' && prefix && !text.toString().endsWith('.') && start === end && end === text.length && canStartHeading(block.get('type')) && !block.get('dualGroup')) {
      edit(id, prefix + ' ', { start: 0, end })
      return
    }
    if (throughEnter && start === end && end === text.length && canStartHeading(block.get('type')) && !block.get('dualGroup') && prefix) {
      edit(id, prefix + ' ', { start: 0, end })
      return
    }
    const runs = sliceRuns(text, Math.max(0, start - 1), Math.max(start, 1))
    const attrs = attributed({ ...runs[0]?.attributes, ...(marks.current?.id === id ? marks.current.attrs : {}) },revision)
    for (const key of Object.keys(attrs)) if (attrs[key] === false) delete attrs[key]
    if(!revision && keyForRevision(revisionColor))attrs.revisionColor=revisionColor
    if (pair) value = type === 'Character' && !/\s$/.test(text.toString().slice(0,start)) ? ' ()' : '()'
    const parts = soft ? [value] : value.replace(/\r\n?/g, '\n').split('\n')
    const emptyCueReturn = throughEnter && block.get('type') === 'Character'
      && !block.get('dualGroup') && !text.toString().trim()
    let target = id, cursor = start + parts[0].length - (pair ? 1 : 0), selectFrom: number | undefined
    const guess = guessSpeaker && throughEnter && start === end && end === text.length && type === 'Dialogue'
      ? alternateSpeaker(orderedBlocks(doc), block, removedEntries(doc, 'Character')) : ''
    if (parts.length > 1) undoManager?.stopCapturing()
    doc.transact(() => {
      if (throughEnter && start === 0 && end === 0 && text.length && block.get('type') === 'Scene Heading') {
        target = addScene(doc, id, 'before')
        select(target, 0)
        return
      }
      if (emptyCueReturn) {
        if (text.length) {if(revision)recordCut(passage(block),0,text.length,revision);text.delete(0,text.length)}
        block.set('type', 'Action')
        select(id, 0)
        return
      }
      if (makeNote) block.set('type', 'Parenthetical')
      const shifted=parts.length>1?blockCuts(passage(block)).filter(c=>c.offset>end):[]
      if (end > start) {if(revision)recordCut(passage(block),start,end,revision);text.delete(start, end-start)}
      if (parts.length === 1) {
        if (value) text.insert(start, value, attrs)
        if (value && canStartHeading(block.get('type')) && !block.get('dualGroup') && hasSlugPrefix(text.toString())) {
          if (block.get('type') !== 'Scene Heading') block.set('type', 'Scene Heading')
        }
      } else {
        const tail = sliceRuns(text, start)
        if (text.length > start) text.delete(start, text.length - start)
        if (parts[0]) text.insert(start, parts[0], attrs)
        commitName(id)
        const members = orderedBlocks(doc)
        const index = members.indexOf(block) + 1
        let previous = block, kind = String(block.get('type'))
        let dual = block.get('dualGroup')
        const side = block.get('dualSide')
        const nextMember = members[index]
        const endsGroup = !dual || nextMember?.get('dualGroup') !== dual
        for (let i = 1; i < parts.length; i++) {
          const line = parts[i]
          const pastedHeading = !throughEnter && hasSlugPrefix(line)
          if (pastedHeading) kind = 'Scene Heading'
          else if (!(throughEnter && tail.length && i === 1)) kind = returnElement(doc, kind)
          // Enter after the last right-hand speech starts the next normal cue. Within
          // either column a split continues that speaker and stays inside the pair.
          if (dual && kind === 'Character' && !(endsGroup && !tail.length)) kind = 'Dialogue'
          if (kind !== 'Dialogue' && kind !== 'Parenthetical') dual = undefined
          target = crypto.randomUUID()
          const added = makeBlock(kind, '', target)
          if (dual) { added.set('dualGroup', dual); added.set('dualSide', side) }
          insertAfterBlock(doc, previous, added); previous = added; const t = asText(added)
          if (guess && kind === 'Character' && !tail.length) {
            t.insert(0, guess,attrs); cursor = guess.length; selectFrom = 0
            guessed.current = { id: target, name: guess }
          } else {
            if (line) t.insert(0, line, attrs)
            if (i === parts.length - 1) { cursor = line.length; insertRuns(t, cursor, tail); for(const cut of shifted)moveCut(cut,passage(added),cursor+cut.offset-end) }
          }
        }
      }
      if(target!==id)pendingNames.current.add(target)
      select(target, selectFrom ?? cursor, cursor)
    }, editorOrigin)
    if (parts.length > 1) { undoManager?.stopCapturing(); onActive(target); marks.current = null }
    const edited = lookup(target)
    if (edited && !guessed.current) updateMenu(edited, cursor)
    else setMenu(null)
    restore()
  }
  function join(id: string, direction: -1 | 1) {
    const list = orderedBlocks(doc), index = list.findIndex(b => b.get('id') === id)
    if (index < 0 || !list[index + direction]) return
    const first = list[Math.min(index, index + direction)], second = list[Math.max(index, index + direction)]
    if(language&&(asText(first)===first.get('text'))!==(asText(second)===second.get('text'))){select(direction<0?first.get('id'):second.get('id'),direction<0?asText(first).length:0);restore();return}
    const firstText = asText(first), at = firstText.length, target = String(first.get('id'))
    undoManager?.stopCapturing()
    doc.transact(() => {
      const carry=blockCuts(passage(second))
      if(revision)recordCut(passage(first),at,at,revision,'¶')
      insertRuns(firstText, at, sliceRuns(asText(second)))
      for(const cut of carry)moveCut(cut,passage(first),at+cut.offset)
      if(language){const t=asText(second);t.delete(0,t.length)}else array.delete(array.toArray().indexOf(second), 1); select(target, at)
    }, editorOrigin)
    onActive(target); restore(); undoManager?.stopCapturing()
  }
  function remove(id: string, direction: -1 | 1, word = false, range?: RangeInBlock) {
    const block = lookup(id), el = field(id)
    if (readOnly || !block || !el) return
    const text = asText(block), { start, end } = range ?? rangeFor(el, text)
    if (start !== end) return edit(id, '', { start, end })
    if ((direction < 0 && !start) || (direction > 0 && end === text.length)) return join(id, direction)
    const value = text.toString()
    if (!word) return edit(id, '', deleteSpan(value, start, direction < 0))
    let size: number
    if (direction < 0) {
      const preceding = value.slice(0, start)
      size = preceding.match(/(?:\s+|\S+\s*)$/u)?.[0].length ?? 1
      edit(id, '', { start: Math.max(0, start - size), end })
    } else {
      const following = value.slice(end)
      size = following.match(/^(?:\s+|\S+\s*)/u)?.[0].length ?? 1
      edit(id, '', { start, end: Math.min(text.length, end + size) })
    }
  }
  function format(mark: Mark) {
    if (readOnly) return
    const span = selectedPassage()
    if (span) {
      const ranges = span.blocks.map((b, i) => {
        const text = asText(b)
        return {text, start: i === 0 ? span.start : 0, end: i === span.blocks.length - 1 ? span.end : text.length}
      }).filter(r => r.start < r.end)
      const enabled = !ranges.every(r => sliceRuns(r.text, r.start, r.end).every(run => run.attributes?.[mark]))
      doc.transact(() => { for (const r of ranges) r.text.format(r.start, r.end-r.start, {[mark]:enabled || null}) }, editorOrigin)
      const first = field(span.blocks[0].get('id')), last = field(span.blocks[span.blocks.length-1].get('id'))
      if (first && last) window.getSelection()?.setBaseAndExtent(...domPoint(first,span.start),...domPoint(last,span.end))
      return
    }
    const id = saved.current?.headId || saved.current?.id || activeId, el = field(id), block = lookup(id)
    if (!block || !el) return
    const text = asText(block), { start, end } = rangeFor(el, text)
    if (start === end) {
      const attrs = sliceRuns(text, Math.max(0, start - 1), Math.max(1, start))[0]?.attributes ?? {}
      const prior = marks.current?.id === id ? marks.current.attrs : {}
      marks.current = { id, attrs: { ...prior, [mark]: !(prior[mark] ?? attrs[mark]) } }
      select(id, start); restore(); return
    }
    const enabled = !sliceRuns(text, start, end).every(run => run.attributes?.[mark])
    doc.transact(() => { text.format(start, end - start, { [mark]: enabled ? true : null }); select(id, start, end) }, editorOrigin)
    restore()
  }
  function focusBlock(id: string,start=0,end=start) {
    select(id, start, end); restore(); onActive(id)
    requestAnimationFrame(() => { restore(); field(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) })
  }
  function find(query: string) {
    if (!query) { lastFind.current = { query: '', id: '', start: -1 }; return false }
    const prev = lastFind.current, repeat = prev.query.toLowerCase() === query.toLowerCase()
    const all = orderedBlocks(doc), startBlock = repeat ? Math.max(0, all.findIndex(b => b.get('id') === prev.id)) : 0
    for (let step = 0; step <= all.length && all.length; step++) {
      const block = all[(startBlock + step) % all.length], id = String(block.get('id'))
      const index = asText(block).toString().toLowerCase().indexOf(query.toLowerCase(), repeat && !step ? prev.start + 1 : 0)
      if (index >= 0) {
        select(id, index, index + query.length); restore(); onActive(id); field(id)?.scrollIntoView({ block: 'center', inline: 'nearest' }); lastFind.current = { query, id, start: index }; return true
      }
    }
    return false
  }
  useImperativeHandle(ref, () => ({ focusBlock, changeType, format, lockPages, undo: () => { if (!documentReadOnly) undoManager?.undo() }, redo: () => { if (!documentReadOnly) undoManager?.redo() }, find, print: () => window.print() }))

  function paint(targets:PassageTarget[]){
    if(!tagging||!tagger)return
    if(!tagger.categories.length){tagger.notify('Choose a Tagger department first.');return}
    if(!targets.length)return
    undoManager?.stopCapturing()
    const message=applyDepartmentTags(doc,targets,tagger.categories,documentReadOnly)
    undoManager?.stopCapturing()
    if(message)tagger.notify(message)
  }
  function finishStroke(e:React.PointerEvent<HTMLDivElement>){
    const start=stroke.current
    if(!tagging||!start||e.pointerId!==start.id)return
    stroke.current=null;e.stopPropagation()
    const selection=window.getSelection(),root=host.current
    if(!root)return
    const moved=Math.hypot(e.clientX-start.x,e.clientY-start.y)>3
    if(moved&&selection&&!selection.isCollapsed&&root.contains(selection.anchorNode)&&root.contains(selection.focusNode)){
      paint(selectedTargets(doc))
      selection.removeAllRanges()
      return
    }
    if(moved||!start.field.contains(e.target as Node))return
    const id=start.field.dataset.block!,block=lookup(id),at=atPoint(start.field,e.clientX,e.clientY)
    if(!block||at===undefined)return
    const word=wordAt(asText(block).toString(),at)
    if(!word)return
    const rects=inkRect(start.field,word.start,word.end)
    if(rects.some(r=>e.clientX>=r.left-1&&e.clientX<=r.right+1&&e.clientY>=r.top-1&&e.clientY<=r.bottom+1))paint([{blockId:id,...word,language}])
  }
  function onKey(event: ReactKey<HTMLDivElement>) {
    if((event.target as Element).closest('[data-board-ui]'))return
    if(tagging&&tagger){
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();tagger.finish();return}
      if(event.key==='Enter'){event.preventDefault();event.stopPropagation();paint(selectedTargets(doc,undefined,true));return}
      if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){
        event.preventDefault();event.stopPropagation()
        if(event.shiftKey||event.key.toLowerCase()==='y')undoManager?.redo();else undoManager?.undo()
        return
      }
    }
    const element = fieldOf(event.target), id = element?.dataset.block
    if (!id || !element || event.nativeEvent.isComposing) return
    if(event.key==='Enter'&&event.altKey&&!event.metaKey&&!event.ctrlKey){
      if(element.dataset.element==='Scene Heading'&&onSceneInfo){event.preventDefault();onSceneInfo(id);return}
      const at=domSelection(element)?.head
      if(at!==undefined&&openAt(id,at)){event.preventDefault();return}
    }
    const block = lookup(id)
    if (!block) return
    const key = event.key, mod = event.ctrlKey || event.metaKey
    if (mod && key.toLowerCase() === 'a' && !event.altKey) {
      event.preventDefault()
      const all = orderedBlocks(doc), first = all[0], last = all[all.length - 1]
      const a = field(first.get('id')), b = field(last.get('id'))
      if (a && b) window.getSelection()?.setBaseAndExtent(...domPoint(a, 0), ...domPoint(b, asText(last).length))
      return
    }
    if(readOnly)return
    if (mod && !event.shiftKey && !event.altKey && /^\d$/.test(key)) {
      event.preventDefault(); changeType(id, elementKeys[Number(key)]); return
    }
    if ((key === 'Backspace' || key === 'Delete') && replacePassage('')) { event.preventDefault(); return }
    if (key === 'Enter' && replacePassage('\n', !event.shiftKey, event.shiftKey)) { event.preventDefault(); return }
    if (key === 'Enter' && event.shiftKey) { event.preventDefault(); edit(id, '\n', undefined, false, false, true); return }
    if (mod && ['b', 'i', 'u'].includes(key.toLowerCase())) { event.preventDefault(); format(({ b: 'bold', i: 'italic', u: 'underline' } as const)[key.toLowerCase() as 'b' | 'i' | 'u']); return }
    if (mod && ['z', 'y'].includes(key.toLowerCase())) { event.preventDefault(); if (event.shiftKey || key.toLowerCase() === 'y') undoManager?.redo(); else undoManager?.undo(); return }
    if (menu?.id === id && menu.type === block.get('type') && menu.line === asText(block).toString() && menu.caret === rangeFor(element, asText(block)).start && !mod && !event.shiftKey) {
      if (key === 'Escape') {
        event.preventDefault(); event.stopPropagation()
        const prefix = !menu.speech && barePrefix(menu.line)
        if (prefix) edit(id, prefix + ' ', { start: 0, end: asText(block).length })
        setMenu(null); return
      }
      if (menu.category === 'element' && !mod && /^[0-9]$/.test(key)) {
        event.preventDefault(); changeType(id,elementKeys[Number(key)]); return
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault()
        const index = menu.index < 0 ? (key === 'ArrowDown' ? 0 : menu.choices.length - 1)
          : (menu.index + (key === 'ArrowDown' ? 1 : -1) + menu.choices.length) % menu.choices.length
        setMenu({ ...menu, index }); return
      }
      const emptyNote = menu.speech && block.get('type') === 'Parenthetical' && !menu.speech.query && menu.index < 0
      if ((key === 'Tab' && !emptyNote) || (key === 'Enter' && menu.index >= 0)) {
        event.preventDefault(); acceptChoice(id, menu.choices[Math.max(0, menu.index)]); return
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight') setMenu(null)
    }
    if (key === 'ArrowDown' && !menu && !mod && !event.shiftKey && ['Character','Transition','Scene Heading'].includes(block.get('type')) && updateMenu(block, rangeFor(element,asText(block)).end, true)) {
      event.preventDefault(); return
    }
    if (key === 'Enter') {
      event.preventDefault()
      if (!asText(block).length && ['Action','General'].includes(block.get('type'))) { updateMenu(block,0,true); return }
      edit(id, '\n', undefined, true); return
    }
    if (key === 'Tab') {
      event.preventDefault()
      if (!event.shiftKey) {
        const text = asText(block), { start, end } = rangeFor(element, text)
        if (isSelectedGuess(id, text, start, end)) {
          speechEdit(() => ({ block: followingDialogue(doc, block), caret: 0 })); return
        }
        if (block.get('type') === 'Dialogue' || (block.get('type') === 'Character' && text.toString().trim())) {
          speechEdit(() => ({ block: startParenthetical(doc, block, end,revision,asText), caret: 1 })); return
        }
        if (block.get('type') === 'Parenthetical') {
          speechEdit(() => ({ block: finishParenthetical(doc, block,revision,asText,!!language), caret: 0 })); return
        }
      }
      if (!event.shiftKey) {
        const type = block.get('type'), text = asText(block), line = text.toString()
        const {start, end} = rangeFor(element, text)
        if (type === 'Scene Heading' && start === end && end === text.length && hasSlugPrefix(line) && !parseSceneHeading(line).time && !/\s+[-–—]\s*$/.test(line) && !barePrefix(line.trim())) {
          edit(id, line.trimEnd() + ' - ', { start: 0, end }); return
        }
        const target = ({ Action:'Character', General:'Character', Character:'Transition', Transition:'Scene Heading', 'Scene Heading':'Action', Shot:'Action' } as Record<string,string>)[type]
        if (target) {
          if (!line.trim()) changeType(id, target)
          else speechEdit(() => {
            const next = makeBlock(target); insertAfterBlock(doc, block, next)
            return { block: next, caret: 0 }
          })
          return
        }
      }
      const index = paragraphTypes.findIndex(type => type === block.get('type'))
      changeType(id, paragraphTypes[(index + (event.shiftKey ? -1 : 1) + paragraphTypes.length) % paragraphTypes.length]); return
    }
    if (key === 'Backspace' || key === 'Delete') { event.preventDefault(); remove(id, key === 'Backspace' ? -1 : 1, mod || event.altKey); return }
    if (key === 'Escape') { setMenu(null); return }
    if (event.shiftKey || mod || event.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return
    const text = asText(block), { start, end } = rangeFor(element, text)
    if (start !== end) return
    const backward = key === 'ArrowUp' || key === 'ArrowLeft'
    let atEdge = backward ? !start : end === text.length
    if (!atEdge && (key === 'ArrowUp' || key === 'ArrowDown')) {
      const sel = window.getSelection()
      if (sel?.rangeCount) {
        const rect = sel.getRangeAt(0).getBoundingClientRect(), bounds = element.getBoundingClientRect()
        const line = parseFloat(getComputedStyle(element).lineHeight)
        atEdge = rect.height > 0 && (backward ? rect.top - bounds.top < line / 2 : bounds.bottom - rect.bottom < line / 2)
      }
    }
    if (atEdge) {
      const list = orderedBlocks(doc), neighbor = list[list.indexOf(block) + (backward ? -1 : 1)]
      if (neighbor) { event.preventDefault(); const target = String(neighbor.get('id')); select(target, backward ? asText(neighbor).length : 0); restore(); onActive(target); field(target)?.scrollIntoView({ block: 'nearest' }) }
    }
  }

  // Native beforeinput covers mobile, virtual keyboards, dictation, and spelling replacements.
  useLayoutEffect(() => {
    const root = host.current
    const listener = (nativeEvent: Event) => {
    const event = nativeEvent as InputEvent
    // Manuscripts can be copied or linked to artwork. A browser's drag cleanup
    // must never turn that operation into a screenplay deletion or insertion.
    if(isManuscriptDragInput(event)){
      nativeDragInput.current=!event.cancelable
      if(event.cancelable)event.preventDefault()
      return
    }
    nativeDragInput.current=false
    const el = fieldOf(event.target), id = el?.dataset.block
    if (!event.cancelable || event.isComposing)return
    if(!el || !id){if(event.target===root?.querySelector('.sp-pages'))event.preventDefault();return}
    if(composing.current.has(id))return
    if (readOnly) { event.preventDefault(); return }
    const kind = event.inputType
    if ((kind === 'insertText' || kind === 'insertReplacementText') && event.data !== null && replacePassage(event.data)) { event.preventDefault(); return }
    if (kind.startsWith('delete') && replacePassage('')) { event.preventDefault(); return }
    const target = event.getTargetRanges?.()[0]
    const range = target && el.contains(target.startContainer) && el.contains(target.endContainer) ? { start: domIndex(el, target.startContainer, target.startOffset), end: domIndex(el, target.endContainer, target.endOffset) } : undefined
    if (['insertText', 'insertReplacementText'].includes(kind) && event.data !== null) { event.preventDefault(); edit(id, event.data, kind === 'insertReplacementText' ? range : undefined, false, kind === 'insertText') }
    else if (['insertParagraph', 'insertLineBreak'].includes(kind)) { event.preventDefault(); if (!replacePassage('\n', kind === 'insertParagraph', kind === 'insertLineBreak')) edit(id, '\n', range, kind === 'insertParagraph', false, kind === 'insertLineBreak') }
    else if (kind.startsWith('delete')) { event.preventDefault(); remove(id, kind.includes('Forward') ? 1 : -1, kind.includes('Word'), range) }
    else if (kind === 'historyUndo' || kind === 'historyRedo') { event.preventDefault(); if (kind === 'historyUndo') undoManager?.undo(); else undoManager?.redo() }
    else if (kind.startsWith('format')) { event.preventDefault(); const mark = kind.slice(6).toLowerCase(); if (mark === 'bold' || mark === 'italic' || mark === 'underline') format(mark) }
      else if(!kind.includes('Composition'))event.preventDefault()
    }
    root?.addEventListener('beforeinput', listener)
    return () => root?.removeEventListener('beforeinput', listener)
  })

  // Preserve the IME's local editing buffer while remote changes arrive. Apply only the
  // changed range using positions anchored in the document from composition start.
  const composition = useRef<{ id: string; base: string; positions: Y.RelativePosition[] } | null>(null)
  function reconcile(el: HTMLElement, base: string, positions?: Y.RelativePosition[]) {
    const id = el.dataset.block!, block = lookup(id)
    if (!block || readOnly) return
    const text = asText(block), result = (el.textContent ?? '').replace(/\u00a0/g, ' ')
    let start = 0, suffix = 0
    while (start < base.length && start < result.length && base[start] === result[start]) start++
    while (suffix < base.length - start && suffix < result.length - start && base[base.length - 1 - suffix] === result[result.length - 1 - suffix]) suffix++
    const to = base.length - suffix
    const resolve = (at: number) => positions ? Y.createAbsolutePositionFromRelativePosition(positions[at], doc)?.index ?? at : at
    const left = resolve(start), right = resolve(to)
    if (base !== result) edit(id, result.slice(start, result.length - suffix), { start: left, end: Math.max(left, right) })
    else { appendRuns(el, text, block,contextKey(id),showTags); select(id, Math.min(left, text.length)); restore() }
  }
  useLayoutEffect(() => {
    if (typeof Highlight === 'undefined' || !CSS.highlights || !host.current) return
    const fields = new Map(Array.from(host.current.querySelectorAll<HTMLElement>('[data-block]'), el => [el.dataset.block, el]))
    const registered: {layer: Highlight; range: Range}[] = []
    const paint = (name: string, id: string, start?: number, end?: number) => {
      const el=fields.get(id)
      if (!el || start===undefined || end===undefined || end<=start) return
      const range=document.createRange()
      range.setStart(...domPoint(el,start)); range.setEnd(...domPoint(el,end))
      const layer=CSS.highlights.get(name) || new Highlight()
      if (!CSS.highlights.has(name)) CSS.highlights.set(name,layer)
      layer.add(range); registered.push({layer,range})
    }
    for(const anchor of recentTags){
      const block=lookup(anchor.blockId),hit=block&&resolveAssetAnchor(doc,block,anchor)
      if(hit)paint('cutroom-just-tagged',anchor.blockId,hit.start,hit.end)
    }
    if(spelling&&!readOnly&&spellBook)for(const row of rows){
      const line=asText(row).toString()
      for(const m of spellingTokens(line)){
        const start=m.index,end=start+m[0].length
        if(misspelt(m[0],spellBook,spellNames)&&!ignoredSpellingAt(doc,row.get('id'),start,end))paint('cutroom-spelling',row.get('id'),start,end)
      }
    }
    if(feedbackVisible&&draftAnchor)for(const part of draftAnchor.parts || [draftAnchor]){
      const block=lookup(part.blockId),text=block&&asText(block), range=text && readSpan(doc,text,part.rangeStart,part.rangeEnd)
      if(range)paint('cutroom-active-comment',part.blockId,range.start,range.end)
    }
    for(const [id,ranges] of threadRanges) for(const t of ranges) paint(t.id===selectedThread ? 'cutroom-active-comment' : 'cutroom-comment',id,t.start,t.end)
    return ()=>{for(const {layer,range} of registered) layer.delete(range)}
  })
  const threadRanges=feedbackVisible?openThreadRanges(doc,asText):new Map<string,ReturnType<typeof openThreadRanges> extends Map<string,infer T>?T:never>()
  const renderParagraph = (source: Entry) => {const entry={...source,text:asText(source.block),block:passage(source.block)};return <Paragraph key={entry.id} spellSignature={spelling&&!readOnly?acceptedSpellingRanges(entry.block,spellNames).map(r=>r.start+':'+r.end).join(','):''} showTags={showTags} appearanceKey={contextKey(entry.id)} appearanceSignature={scriptMarks(doc,entry.id,entry.type,showTags,contextKey(entry.id)).signature} spelling={spelling} bookmarked={doc.getMap('bookmarks').has(entry.id)} entry={displayNumbers?.has(entry.id)&&!entry.number?{...entry,number:displayNumbers.get(entry.id)!}:entry} readOnly={readOnly} numbered={showNumbers} menu={menu?.id === entry.id && activeId === entry.id && menu.type === entry.type && menu.line === entry.text.toString() && !readOnly ? menu : null} choose={choice => acceptChoice(entry.id, choice)} occupants={people.filter(person => person.blockId === entry.id)} composing={composing}  />}
  return <div className={"sp-paper-host" + (a4 ? " sp-a4" : "")} ref={host} data-language={language} lang={language} data-art-document={doc.guid} data-page-count={pages.length} data-navigation-numbers={navigationNumbers||undefined} data-editable={!readOnly} data-tagger={tagging||undefined}
    onContextMenu={e=>{if(tagging&&!(e.target as Element).closest('[data-board-ui]')){e.preventDefault();e.stopPropagation()}}}
    onPointerCancel={()=>{stroke.current=null}}
    onPointerUp={finishStroke}
    onKeyDown={onKey}
    onFocus={e => { const id = fieldOf(e.target)?.dataset.block; if (id && id !== activeId) onActive(id) }}
    onBlur={e => { if (!host.current?.contains(e.relatedTarget as Node | null)) {setMenu(null);for(const id of [...pendingNames.current])commitName(id)} }}
    onPointerDown={e => {
      setMenu(null);marks.current=null;stroke.current=null
      if(!tagging||e.button!==0)return
      const el=(e.target as HTMLElement).closest<HTMLElement>('.sp-editable[data-block]')
      if(el){stroke.current={id:e.pointerId,x:e.clientX,y:e.clientY,field:el};e.stopPropagation()}
    }}
    onClick={e=>{
      if(tagging){e.stopPropagation();return}
      const target=e.target as HTMLElement,selection=window.getSelection()
      if(e.detail>1||target.closest('button')||selection&&!selection.isCollapsed)return
      const field=target.closest<HTMLElement>('.sp-editable[data-block]')
      if(!field)return
      const id=field.dataset.block!
      if(field.dataset.element==='Scene Heading'&&onSceneInfo){e.stopPropagation();onSceneInfo(id);return}
      const tag=showTags&&target.closest<HTMLElement>('[data-script-tag]')
      if(tag&&tag.dataset.assetKey){e.stopPropagation();links.activate(tag,assetsOf(doc).byBlock.get(id));return}
      const at=domSelection(field)?.head,hit=threadRanges.get(id)?.find(t=>at!==undefined&&at>=t.start&&at<t.end)
      if(hit){e.stopPropagation();onNote(id,hit.id)}
    }}
    onCopy={e => copyPassage(e, false)} onCut={e => copyPassage(e, true)} onPaste={paste}
    onDragStart={e=>{if(isManuscriptSurface(e.target)){remember();e.dataTransfer.effectAllowed='copy'}}}
    onDrop={e=>{if(isManuscriptSurface(e.target))e.preventDefault()}}
    onInput={e => {
      if(isManuscriptDragInput(e.nativeEvent as InputEvent)||(nativeDragInput.current&&isManuscriptSurface(e.target))){
        nativeDragInput.current=false;pending.current=!!saved.current;repaintAfterDrag();return
      }
      const el = fieldOf(e.target), id = el?.dataset.block; if (!el || !id || composing.current.has(id)) return; const block = lookup(id); if (block && el.textContent !== asText(block).toString()) reconcile(el, asText(block).toString()) }}
    onCompositionStart={e => { const el = fieldOf(e.target), id = el?.dataset.block, block = id && lookup(id); if (!block || !id) return; const text = asText(block); composing.current.add(id); composition.current = { id, base: text.toString(), positions: Array.from({ length: text.length + 1 }, (_, i) => rel(text, i)) } }}
    onCompositionEnd={e => { const el = fieldOf(e.target), state = composition.current; if (el && state) { composing.current.delete(state.id); reconcile(el, state.base, state.positions); composition.current = null } }}>
    {!tagging&&links.popup}
    {a4 && <style>{'@media print { @page { size: A4 portrait; } }'}</style>}
    <div key={dragPaint} className={renderBoard?"sp-pages dept-editing-grid":"sp-pages"} spellCheck={spelling&&!readOnly} contentEditable={!readOnly} suppressContentEditableWarning tabIndex={readOnly&&!tagging?-1:0} aria-label="Screenplay manuscript" style={{ ...pageVariables(doc), '--sp-width': `${sheetWidth}px` } as CSSProperties}>
      {renderBoard?renderBoard(scene=><div className="sp-sheet dept-manuscript" aria-label={'Script for scene '+(scene.number||scene.heading)}>
        <div className="sp-manuscript"><ManuscriptRows rows={scene.rows} paragraph={renderParagraph}/></div>
      </div>):<>{title && meta.get('includeTitlePage') !== false && <section contentEditable={false} className="sp-print-title" aria-label="Screenplay title page"><div><h1>{title}</h1>{author && <><p>{String(meta.get('credit') ?? 'Written by')}</p><p>{author}</p></>}{meta.get('source') ? <p>{String(meta.get('source'))}</p> : null}</div><div className="cover-bottom"><span>{[meta.get('contact'),meta.get('copyright')].filter(Boolean).join('\n')}</span><span>{String(meta.get('draftDate') || '')}</span></div></section>}
      {pages.map((page, i) => <section key={i} className="sp-sheet" aria-label={`Screenplay page ${labels[i]}`} data-page={labels[i]}>
        {meta.get('pageNumbers')!==false && (i > 0 || meta.get('firstPageNumber') !== false) && <span contentEditable={false} className="sp-page-number" aria-hidden="true">{labels[i]}.</span>}
        {meta.get('pageHeader') ? <div contentEditable={false} className="sp-extra sp-header">{String(meta.get('pageHeader'))}</div> : null}
        {meta.get('pageFooter') ? <div contentEditable={false} className="sp-extra sp-footer">{String(meta.get('pageFooter'))}</div> : null}
        <div className="sp-manuscript"><ManuscriptRows rows={page} paragraph={renderParagraph}/></div>
      </section>)}</>}
    </div>
  </div>
})
export default Paper
