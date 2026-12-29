import * as Y from 'yjs'
import { editorOrigin } from './model'

type Attrs = Record<string, string | number | boolean>
export type Run = { insert: string; attributes?: Attrs }
export type ListStyle = 'bullet' | 'decimal' | 'alpha' | 'lowerAlpha' | 'roman' | 'upperRoman'
export type List = { kind: ListStyle; depth: number; base?:ListStyle }
export type Alignment = 'left'|'center'|'right'
export type Paragraph = { runs: Run[]; list?: List; align?:Alignment }
export type DocumentContent = Paragraph[]
const listKinds = ['bullet','decimal','alpha','lowerAlpha','roman','upperRoman']
export const emptyParagraph = (): Paragraph => ({ runs: [] })
const equalAttrs = (a: Attrs = {}, b: Attrs = {}) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => a[key] === b[key])
export function appendRun(runs: Run[], insert: string, attributes?: Attrs) {
  if (!insert) return
  const previous = runs.at(-1)
  if (previous && equalAttrs(previous.attributes, attributes)) previous.insert += insert
  else runs.push({ insert, attributes })
}
export function plainDocument(value: string): DocumentContent {
  return value.replace(/\r\n?/g, '\n').split('\n').map(line => ({ runs: line ? [{ insert: line }] : [] }))
}
export const paragraphText = (paragraph: Paragraph) => paragraph.runs.map(run => run.insert).join('')
export const plainContent = (paragraphs: DocumentContent) => paragraphs.map(paragraphText).join('\n')
export const validAlignment=(a:unknown):Alignment|undefined=>a==='center'||a==='right'||a==='left'?a:undefined
function validList(kind: unknown, depth: unknown, base?:unknown): List | undefined {
  if (!listKinds.includes(String(kind))) return undefined
  return { kind: kind as ListStyle, depth: Math.max(0, Math.min(8, Number(depth) || 0)), ...(listKinds.includes(String(base))?{base:base as ListStyle}:{}) }
}
export function documentContent(text: Y.Text): DocumentContent {
  const paragraphs = [emptyParagraph()]
  for (const run of text.toDelta() as Run[]) {
    if (typeof run.insert !== 'string') continue
    const { list, depth, listBase, align, ...marks } = run.attributes || {}
    run.insert.split('\n').forEach((piece, index) => {
      if (index) {
        paragraphs[paragraphs.length - 1].list = validList(list, depth, listBase)
        paragraphs[paragraphs.length - 1].align = validAlignment(align)
        paragraphs.push(emptyParagraph())
      }
      appendRun(paragraphs[paragraphs.length - 1].runs, piece, marks)
    })
  }
  paragraphs[paragraphs.length - 1].list = validList(text.getAttribute('tailList'), text.getAttribute('tailDepth'),text.getAttribute('tailListBase'))
  paragraphs[paragraphs.length-1].align=validAlignment(text.getAttribute('tailAlign'))
  return paragraphs
}
function flatten(paragraphs: DocumentContent) {
  const runs: Run[] = []
  paragraphs.forEach(({ runs: inline, list, align }, index) => {
    inline.forEach(run => appendRun(runs, run.insert, run.attributes))
    if (index < paragraphs.length - 1) appendRun(runs, '\n', {...(list?{list:list.kind,depth:list.depth,...(list.base?{listBase:list.base}:{})}:{}),...(align?{align}:{})})
  })
  return runs
}

// Reconcile only changed characters and attributes so other editors retain their cursors and edits.
export function writeDocument(text: Y.Text, paragraphs: DocumentContent) {
  const desired = flatten(paragraphs), next = desired.map(run => run.insert).join(''), old = text.toString()
  let head = 0, tail = 0
  while (head < old.length && head < next.length && old[head] === next[head]) head++
  while (tail < old.length - head && tail < next.length - head && old[old.length-1-tail] === next[next.length-1-tail]) tail++
  text.doc?.transact(() => {
    const removed = old.length - head - tail, inserted = next.slice(head, next.length-tail)
    if (removed) text.delete(head, removed)
    if (inserted) text.insert(head, inserted)
    const actual = text.toDelta() as Run[]
    let offset = 0, a = 0, b = 0, ai = 0, bi = 0
    while (a < actual.length && b < desired.length) {
      const before = actual[a].attributes || {}, after = desired[b].attributes || {}
      const count = Math.min(actual[a].insert.length-ai, desired[b].insert.length-bi)
      if (!equalAttrs(before, after)) {
        const update: Record<string, unknown> = { ...after }
        for (const key of Object.keys(before)) if (!(key in after)) update[key] = null
        text.format(offset, count, update)
      }
      offset += count; ai += count; bi += count
      if (ai === actual[a].insert.length) { a++; ai = 0 }
      if (bi === desired[b].insert.length) { b++; bi = 0 }
    }
    const list = paragraphs.at(-1)?.list
    for (const [key, value] of [['tailList',list?.kind], ['tailDepth',list?.depth],['tailListBase',list?.base],['tailAlign',paragraphs.at(-1)?.align]] as const) {
      if (text.getAttribute(key) === value) continue
      if (value === undefined) text.removeAttribute(key)
      else text.setAttribute(key, value)
    }
  }, editorOrigin)
}

const blockTags = new Set('P DIV LI H1 H2 H3 H4 H5 H6 BLOCKQUOTE SECTION ARTICLE PRE TR'.split(' '))
const blockedTags = new Set('STYLE SCRIPT HEAD SVG MATH TEMPLATE IFRAME OBJECT NOSCRIPT META IMG INPUT'.split(' '))
function inlineStyle(element: HTMLElement, inherited: Attrs): Attrs {
  const tag = element.tagName, style = element.style, marks = { ...inherited }
  if (tag === 'B' || tag === 'STRONG' || style?.fontWeight === 'bold' || Number(style?.fontWeight) >= 600) marks.bold = true
  if (style?.fontWeight === 'normal' || style?.fontWeight === '400') delete marks.bold
  if (tag === 'I' || tag === 'EM' || style?.fontStyle === 'italic') marks.italic = true
  if (style?.fontStyle === 'normal') delete marks.italic
  if (tag==='U'||/\bunderline\b/.test((style?.textDecorationLine||'')+' '+(style?.textDecoration||''))) marks.underline=true
  if (tag === 'SUB' || style?.verticalAlign === 'sub') marks.script = 'sub'
  if (tag === 'SUP' || style?.verticalAlign === 'super') marks.script = 'sup'
  const font = style?.fontSize || ''
  const match = /^(\d+(?:\.\d+)?)(px|pt)$/i.exec(font)
  const legacy = [0,10,13,16,18,24,32,48][Number(element.getAttribute('size'))]
  if (match || legacy) {
    const px = match ? Number(match[1]) * (match[2].toLowerCase() === 'pt' ? 4 / 3 : 1) : legacy
    marks.size = Math.max(8, Math.min(96, Math.round(px)))
  }
  return marks
}

// Convert only text and the supported formats. No pasted elements, attributes or URLs enter the page.
export function readDocumentDOM(root: Node): DocumentContent {
  const output: DocumentContent = []
  let line: Paragraph | undefined
  function start(list?: List,align?:Alignment) { line = { runs: [], list,align }; output.push(line) }
  function visit(node: Node, marks: Attrs, list?: List, activeDepth = -1, align?:Alignment) {
    if (node.nodeType === 3) {
      const value = node.textContent || ''
      if (!value || (!line && /^\s*$/.test(value) && /[\n\r]/.test(value))) return
      if (!line) start(list,align)
      // Browser editing produces literal newlines in plain text pastes and preformatted content.
      value.replace(/\r\n?/g, '\n').split('\n').forEach((part, index) => {
        if (index) start(list,align)
        appendRun(line!.runs, part, marks)
      })
      return
    }
    if (node.nodeType !== 1 && node.nodeType !== 11) return
    const element = node as HTMLElement, tag = element.tagName || ''
    if (blockedTags.has(tag)) return
    if (tag === 'BR') {
      if (!line) start(list,align)
      if (node.nextSibling) start(list,align)
      return
    }
    if (tag === 'OL' || tag === 'UL') {
      const marker=element.getAttribute('type')||element.style?.listStyleType||''
      const kind:ListStyle=tag==='UL'?'bullet':marker==='a'||/lower-(alpha|latin)/.test(marker)?'lowerAlpha':marker==='A'||/upper-(alpha|latin)/.test(marker)?'alpha':marker==='i'||marker==='lower-roman'?'roman':marker==='I'||marker==='upper-roman'?'upperRoman':'decimal'
      line = undefined
      const depth=Math.max(0,activeDepth+1), base=list?.base||list?.kind
      element.childNodes.forEach(child => visit(child, marks, {kind,depth,...(base?{base}:{})}, activeDepth+1,align))
      line = undefined
      return
    }
    const block = blockTags.has(tag)
    const ownList = validList(element.getAttribute?.('data-list'), element.getAttribute?.('data-depth'),element.getAttribute?.('data-base')) || list
    const ownAlign=validAlignment(element.style?.textAlign||element.getAttribute?.('align'))||align
    if (block) start(ownList,ownAlign)
    const attrs = node.nodeType === 1 ? inlineStyle(element, marks) : marks
    const startsWithBlock = element.firstElementChild && blockTags.has(element.firstElementChild.tagName) && element.firstChild === element.firstElementChild
    if (block && startsWithBlock && output.at(-1) === line) { output.pop(); line = undefined }
    element.childNodes.forEach(child => visit(child, attrs, ownList, activeDepth,ownAlign))
    if (block) line = undefined
  }
  root.childNodes.forEach(node => visit(node, {}))
  return output.length ? output : [emptyParagraph()]
}
export function fromHTML(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  return readDocumentDOM(template.content)
}
export function alphaNumber(value: number) {
  let label = ''
  for (let n = value; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65+(n-1)%26)+label
  return label
}
function romanNumber(value:number) {
  let label=''
  for(const [quantity,symbol] of [[1000,'m'],[900,'cm'],[500,'d'],[400,'cd'],[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']] as const){
    while(value>=quantity){label+=symbol;value-=quantity}
  }
  return label
}
export function changeListDepth(list:List,direction:1|-1):List|undefined{
  const depth=Math.min(8,list.depth+direction)
  if(depth<0)return
  const base=list.base||(list.depth===0?list.kind:'decimal')
  const kind=depth===0?base:depth%3===1?'lowerAlpha':depth%3===2?'roman':'decimal'
  return {kind,depth,base}
}
function marker(kind:ListStyle,n:number,depth:number){
  if(kind==='bullet')return ['•','◦','▪'][depth%3]
  const text=kind==='alpha'?alphaNumber(n):kind==='lowerAlpha'?alphaNumber(n).toLowerCase():kind==='roman'?romanNumber(n):kind==='upperRoman'?romanNumber(n).toUpperCase():String(n)
  return text+'.'
}
export function drawDocument(root: HTMLElement, paragraphs: DocumentContent) {
  const fragment = document.createDocumentFragment(), counts: { kind: ListStyle; n: number }[] = []
  for (const { runs, list, align } of paragraphs) {
    const block = document.createElement('div')
    if(align)block.style.textAlign=align
    if (list) {
      counts.length = list.depth+1
      const prior = counts[list.depth], n = prior?.kind === list.kind ? prior.n+1 : 1
      counts[list.depth] = {kind:list.kind,n}
      block.dataset.list = list.kind; block.dataset.depth = String(list.depth)
      if(list.base)block.dataset.base=list.base
      block.dataset.marker = marker(list.kind,n,list.depth)
      block.style.setProperty('--doc-indent',String(list.depth+1))
    } else counts.length = 0
    for (const { insert, attributes = {} } of runs) {
      let node: Node = document.createTextNode(insert)
      const wrap = (tag: string) => { const el=document.createElement(tag); el.appendChild(node); node=el; return el }
      if (attributes.bold) wrap('strong')
      if (attributes.italic) wrap('em')
      if (attributes.underline) wrap('u')
      if (attributes.script === 'sub' || attributes.script === 'sup') wrap(attributes.script)
      if (attributes.size) wrap('span').style.fontSize = Number(attributes.size)+'px'
      block.appendChild(node)
    }
    if (!block.firstChild) block.appendChild(document.createElement('br'))
    fragment.appendChild(block)
  }
  root.replaceChildren(fragment)
}

export function locate(paragraphs: DocumentContent, offset: number) {
  let within = Math.max(0,offset)
  for (let i=0; i<paragraphs.length; i++) {
    const length = paragraphText(paragraphs[i]).length
    if (within <= length || i === paragraphs.length-1) return { line:i, column:Math.min(within,length) }
    within -= length+1
  }
  return { line:0, column:0 }
}
function sliceRuns(runs: Run[], start: number, end = Infinity) {
  const result: Run[] = []; let offset=0
  for (const run of runs) {
    const from = Math.max(0,start-offset), to=Math.min(run.insert.length,end-offset)
    if (from<to) appendRun(result,run.insert.slice(from,to),run.attributes)
    offset+=run.insert.length
  }
  return result
}
export function formatRange(paragraphs: DocumentContent, start:number, end:number, mark:string, value:string|number|boolean) {
  const a=locate(paragraphs,start), b=locate(paragraphs,end)
  const chosen=cutContent(paragraphs,start,end).flatMap(p=>p.runs)
  const remove=mark!=='size' && chosen.length>0 && chosen.every(run=>run.attributes?.[mark]===value)
  return paragraphs.map((paragraph,i)=>{
    if(i<a.line || i>b.line)return paragraph
    const left=i===a.line?a.column:0, right=i===b.line?b.column:Infinity
    const runs=sliceRuns(paragraph.runs,0,left)
    for(const piece of sliceRuns(paragraph.runs,left,right)){
      const attributes={...piece.attributes}
      if(remove)delete attributes[mark]
      else attributes[mark]=value
      appendRun(runs,piece.insert,attributes)
    }
    for(const piece of sliceRuns(paragraph.runs,right))appendRun(runs,piece.insert,piece.attributes)
    return {...paragraph,runs}
  })
}
export function cutContent(paragraphs: DocumentContent, start: number, end: number): DocumentContent {
  const a=locate(paragraphs,start), b=locate(paragraphs,end)
  return paragraphs.slice(a.line,b.line+1).map((row,i)=>({
    ...row, runs:sliceRuns(row.runs, i===0?a.column:0, i===b.line-a.line?b.column:Infinity)
  }))
}
export function spliceContent(paragraphs: DocumentContent, start: number, end: number, insert: DocumentContent): DocumentContent {
  const a=locate(paragraphs,start), b=locate(paragraphs,end), first=paragraphs[a.line], last=paragraphs[b.line]
  const rows=insert.map(row=>({...row,runs:row.runs.slice()}))
  rows[0].list ||= first.list
  rows[0].align ||= first.align
  rows[0].runs=[...sliceRuns(first.runs,0,a.column),...rows[0].runs]
  rows[rows.length-1].runs=[...rows[rows.length-1].runs,...sliceRuns(last.runs,b.column)]
  return [...paragraphs.slice(0,a.line),...rows,...paragraphs.slice(b.line+1)]
}
export function clipboardHTML(paragraphs: DocumentContent) {
  const root=document.createElement('div')
  drawDocument(root,paragraphs)
  const out=document.createElement('div')
  const levels: {list: HTMLElement; item: HTMLElement; kind: ListStyle}[]=[]
  for (const [index,block] of Array.from(root.children).entries()) {
    const style=paragraphs[index].list
    if (!style) {
      levels.length=0
      const p=document.createElement('p');p.style.textAlign=paragraphs[index].align||''; while(block.firstChild)p.appendChild(block.firstChild); out.appendChild(p); continue
    }
    const depth=Math.min(style.depth,levels.length)
    levels.length=Math.min(levels.length,depth+1)
    let level=levels[depth]
    if (level?.kind!==style.kind) {
      const list=document.createElement(style.kind==='bullet'?'ul':'ol')
      const type=({alpha:'A',lowerAlpha:'a',roman:'i',upperRoman:'I',decimal:'1',bullet:''})[style.kind]
      if(type)list.setAttribute('type',type)
      ;(levels[depth-1]?.item || out).appendChild(list)
      level=levels[depth]={list,item:list,kind:style.kind}
    }
    const item=document.createElement('li');item.style.textAlign=paragraphs[index].align||'';while(block.firstChild)item.appendChild(block.firstChild); level.list.appendChild(item); level.item=item
  }
  return out.innerHTML
}
