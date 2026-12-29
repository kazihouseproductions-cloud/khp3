import type * as Y from 'yjs'
import { orderedBlocks, type ScriptBlock } from './model'
import {pageGeometry,defaultMargins} from './pageGeometry'
import { pageSuffix, type PageAnchor } from './PageSetup'
import { sceneColor, sceneColors, sceneNumbers, stylesOf, type ElementStyle } from './writing'

export type Entry = { block: ScriptBlock; id: string; type: string; text: Y.Text; number: string; style?: ElementStyle }
export type LayoutRow = { key: string; entry: Entry } | { key: string; columns: [Entry[], Entry[]] }
export type SceneSpan = {
  id: string
  number: string
  heading: string
  rows: LayoutRow[]
  firstLabel: string
  lastLabel: string
  length: number
}

function countLines(text: string, width: number) {
  return text.split('\n').reduce((sum, line) => {
    let column = 0, count = 1
    for (const word of line.split(/\s+/)) {
      if (!word) continue
      if (column && column + 1 + word.length > width) { count++; column = 0 }
      const length = word.length + column + (column ? 1 : 0)
      count += Math.floor((length - 1) / width)
      column = (length - 1) % width + 1
    }
    return sum + count
  }, 0)
}

function layoutRows(entries: Entry[]): LayoutRow[] {
  const layout: LayoutRow[] = []
  for (let i = 0; i < entries.length;) {
    const entry = entries[i]
    const dual = entry.block.get('dualGroup')
    if (!dual) { layout.push({ key: entry.id, entry }); i++; continue }
    const columns: [Entry[], Entry[]] = [[], []]
    while (i < entries.length && entries[i].block.get('dualGroup') === dual) {
      const member = entries[i++]
      columns[Number(member.block.get('dualSide')) === 1 ? 1 : 0].push(member)
    }
    if (columns[0].length && columns[1].length) layout.push({ key: entry.id, columns })
    else for (const member of columns.flat()) layout.push({ key: member.id, entry: member })
  }
  return layout
}

function height(entry: Entry, chars: number) {
  const ratio = (entry.style?.size || 12) / 12
  return countLines(entry.text.toString(), Math.max(1, Math.floor(chars / ratio))) * ratio
}

function readLayout(doc: Y.Doc,textOf=(b:ScriptBlock):Y.Text=>b.get('text')) {
  const meta = doc.getMap('meta')
  const a4 = meta.get('paperSize') === 'A4'
  const g=pageGeometry(doc)
  const maxLines=Math.max(1,Math.round((a4?56:53)*(g.height-g.top-g.bottom)/(g.height-defaultMargins.top-defaultMargins.bottom)*1.18/g.spacing))
  const widthScale=(g.width-g.left-g.right)/(g.width-defaultMargins.left-defaultMargins.right)
  const anchors = meta.get('lockedPages') as PageAnchor | undefined
  const numbers = sceneNumbers(doc), styles = stylesOf(doc)
  const entries: Entry[] = orderedBlocks(doc).map(block => {
    const id = String(block.get('id')), type = String(block.get('type'))
    return { block, id, type, text: textOf(block), number: numbers.get(id) || '', style: styles.get(type) }
  })
  const layout = layoutRows(entries)
  const pages: LayoutRow[][] = [[]]
  const labels = ['1']
  const scenes: SceneSpan[] = []
  const sceneFor = new Map<string, string>()
  const pageFor = new Map<string, string>()
  let scene: SceneSpan | undefined
  let used = 0, base = 1, overflow = 0
  const sizes=layout.map(row=>{
    const entry='entry' in row?row.entry:row.columns[0][0]
    const width=({Dialogue:36,Parenthetical:26,Character:31}[entry.type]??62)
    const lines='entry' in row?height(entry,width*widthScale):Math.max(...row.columns.map(col=>
      col.reduce((total,e)=>total+height(e,(e.type==='Parenthetical'?22:28)*widthScale),0)))
    return {entry,lines,blank:['Dialogue','Parenthetical'].includes(entry.type)?0:1}
  })
  // The paper editor keeps each paragraph together. Reserve the actual opening
  // paragraph (or cue and first speech), so a new slug cannot strand itself.
  function keepThrough(i:number){
    let end=i
    const type=sizes[i].entry.type
    if(type!=='Scene Heading'&&type!=='Character')return end
    for(let j=i+1;j<sizes.length;j++){
      const next=sizes[j].entry
      if(next.type==='Scene Heading'||next.block.get('pageBreak')||next.block.get('fountainKind')==='page'||(anchors?.[next.id]??0)>base)break
      if(type==='Character'&&!['Parenthetical','Dialogue'].includes(next.type))break
      end=j
      if('columns' in layout[j]||(next.text.toString().trim()&&!['Character','Parenthetical'].includes(next.type)))break
    }
    return end
  }
  let keptUntil=-1
  for (const [i, row] of layout.entries()) {
    let page = pages[pages.length - 1]
    const {entry,lines}=sizes[i],blank=page.length?sizes[i].blank:0
    const through=i>keptUntil?keepThrough(i):i
    let keep=0
    for(let j=i+1;j<=through;j++)keep+=sizes[j].blank+sizes[j].lines
    const issued = anchors?.[entry.id]
    const newIssued = issued !== undefined && issued > base
    const explicitBreak = entry.block.get('pageBreak') || entry.block.get('fountainKind') === 'page'
    if (page.length && (newIssued || explicitBreak || (i>keptUntil && used + blank + lines + keep > maxLines))) {
      // A forced or natural break reserves the rest of this physical page for the preceding scene.
      if (scene) scene.length += Math.max(0, maxLines - used) / maxLines
      page = []; pages.push(page); used = 0
      if (anchors) {
        if (newIssued) { base = issued; overflow = 0 } else overflow++
        labels.push(String(base) + pageSuffix(overflow))
      } else labels.push(String(pages.length))
    } else if (!page.length && newIssued) { base = issued; labels[labels.length - 1] = String(base) }
    keptUntil=Math.max(keptUntil,through)
    const spacing = page.length ? blank : 0
    const label = labels[labels.length - 1]
    if (entry.type === 'Scene Heading') {
      if (scene) scene.length += spacing / maxLines
      scene = { id: entry.id, number: entry.number, heading: entry.style?.caps===false ? entry.text.toString() : entry.text.toString().toLocaleUpperCase(), firstLabel: label, lastLabel: label, rows: [], length: 0 }
      scenes.push(scene)
    } else if (scene) scene.length += spacing / maxLines
    if (scene) {
      scene.lastLabel = label
      scene.rows.push(row)
      // An oversized indivisible paragraph occupies one physical paper sheet in the editor.
      scene.length += Math.min(lines, maxLines) / maxLines
      for (const member of 'entry' in row ? [row.entry] : row.columns.flat()) sceneFor.set(member.id, scene.id)
    }
    used += spacing + lines
    for (const member of 'entry' in row ? [row.entry] : row.columns.flat()) pageFor.set(member.id,label)
    page.push(row)
  }
  return { pages, labels, a4, scenes, sceneFor, pageFor }
}

// Paper, strip and cards share one measurement for each revision of the screenplay.
const cache = new WeakMap<Y.Doc, { layout?: ReturnType<typeof readLayout> }>()
export function screenplayLayout(doc: Y.Doc,textOf?:(b:ScriptBlock)=>Y.Text) {
  if(textOf)return readLayout(doc,textOf)
  let entry = cache.get(doc)
  if (!entry) {
    const current: { layout?: ReturnType<typeof readLayout> } = {}
    doc.on('beforeObserverCalls', (txn: Y.Transaction) => {
      if (txn.changed.size) current.layout = undefined
    })
    cache.set(doc, current)
    entry = current
  }
  return entry.layout ||= readLayout(doc)
}

export function pageRange(scene: SceneSpan) {
  return scene.firstLabel === scene.lastLabel ? 'p. ' + scene.firstLabel : 'pp. ' + scene.firstLabel + '–' + scene.lastLabel
}

export function beatDisplayColor(beat: Y.Map<unknown>) {
  const sceneId = String(beat.get('sceneId') || '')
  if (sceneId && beat.doc && !beat.get('independentColor')) return sceneColor(beat.doc, sceneId)
  const own = String(beat.get('beatColor') || '')
  return /^#[0-9a-f]{6}$/i.test(own) ? own : beat.has('beatColor') ? '' : sceneColors.Sage
}

export function setBeatColor(beat: Y.Map<unknown>, color: string) {
  const id = String(beat.get('sceneId') || '')
  if (id && beat.doc && !beat.get('independentColor')) beat.doc.getMap('sceneColors').set(id, color)
  else beat.set('beatColor', color)
}
