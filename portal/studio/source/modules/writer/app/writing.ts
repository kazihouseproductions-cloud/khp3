import type * as Y from 'yjs'
import { catalog, listEntries, removedEntries, headingPrefix,parseSceneHeading } from './catalog'
import { editorOrigin, orderedBlocks, type ScriptBlock } from './model'

const prefixes = ['INT.', 'EXT.', 'INT./EXT.', 'EXT./INT.', 'I/E.']
const times = ['DAY', 'NIGHT', 'MORNING', 'AFTERNOON', 'EVENING', 'DAWN', 'DUSK', 'CONTINUOUS', 'LATER', 'SAME TIME']
export const canStartHeading = (type: string) => ['Action', 'General', 'Scene Heading'].includes(type)
export const hasSlugPrefix = (line: string) => !!headingPrefix(line)
export function barePrefix(line: string) {
  const text=line.trim()
  if(text!==line)return undefined
  const p=parseSceneHeading(text)
  return text && p.prefix && headingPrefix(text)===text ? p.prefix : undefined
}

export type SlugChoice = { label: string; start: number; value: string }
export function headingChoices(doc: Y.Doc, block: ScriptBlock): SlugChoice[] {
  const line = block.get('text').toString()
  if (!canStartHeading(block.get('type')) || block.get('dualGroup')) return []
  const key = line.toUpperCase()
  if ((key && !key.includes(' ')) || (!key && block.get('type') === 'Scene Heading')) {
    const options = prefixes.filter(p => p.startsWith(key) || p.replace(/\./g, '').startsWith(key.replace(/\./g, '')))
    if (options.length) return options.map(label => ({ label, start: 0, value: label + ' ' }))
  }
  const prefix = headingPrefix(line)
  if (!prefix || !/^\s/.test(line.slice(prefix.length))) return []
  const lead = prefix + (line.slice(prefix.length).match(/^\s+/)?.[0] || '')
  const tail = line.slice(lead.length)
  const separator = [...tail.matchAll(/\s+[-–—]\s*|\s*\/\s*/g)].pop()
  const typedTime=separator&&tail.slice(separator.index!+separator[0].length).trim().toUpperCase()
  if (separator&&(!separator[0].includes('/')||times.some(t=>t.startsWith(typedTime||'')))) {
    const start = lead.length + separator.index!
    const typed = line.slice(start + separator[0].length).toUpperCase()
    const imported = (doc.getMap('meta').get('fdxList.TimeOfDay') as string[] | undefined) || []
    const seen = orderedBlocks(doc).filter(b => b !== block && b.get('type') === 'Scene Heading')
      .map(b => parseSceneHeading(b.get('text').toString()).time).filter((s): s is string => Boolean(s))
    return [...new Set([...times, ...imported, ...seen])].filter(t => t.startsWith(typed) && t !== typed).slice(0, 8)
      .map(label => ({ label, start, value: ' - ' + label }))
  }
  const manual = listEntries(doc, 'Location')
  const imported = (doc.getMap('meta').get('fdxList.Location') as string[] | undefined) || []
  return catalog(doc, 'Location').filter(e => !removedEntries(doc, 'Location').has(e.key)
    && (e.uses.some(b => b !== block) || manual.has(e.key) || imported.some(s => s.toUpperCase() === e.key))
    && e.key.startsWith(tail.toUpperCase())).slice(0, 8)
    .map(e => ({ label: e.key, start: lead.length, value: e.key + ' - ' }))
}

export const fontOptions = ['Courier New', 'Courier Final Draft', 'Courier Prime', 'Arial', 'Georgia', 'Times New Roman', 'Noto Sans Bengali']
export type ElementStyle = { font: string; size: number; bold: boolean; italic: boolean; underline: boolean; caps: boolean }
export const stylesOf = (doc: Y.Doc) => doc.getMap<ElementStyle>('elementStyles')
export function defaultStyle(type: string): ElementStyle {
  return { font: 'Courier New', size: 12, bold: ['Scene Heading', 'Shot'].includes(type),
    italic: false, underline: false, caps: ['Scene Heading', 'Character', 'Transition', 'Shot'].includes(type) }
}
export function fontStack(font: string) {
  const generic = /courier|mono/i.test(font) ? '"Courier New", "Liberation Mono", monospace' : /georgia|times|serif/i.test(font) ? 'serif' : 'sans-serif'
  if (font === 'Noto Sans Bengali') return '"Noto Sans Bengali", "Cutroom Bengali", sans-serif'
  return '"Cutroom Bengali", "' + font.replace(/["\\\n\r]/g, '') + '", ' + generic
}
export const sceneColors = { Sage:'#a3b797', Amber:'#ceb37e', Coral:'#c99987', Rose:'#be98a7', Violet:'#aea2c4', Blue:'#92aec6', Teal:'#8bb4ad' }
export function sceneColor(doc: Y.Doc, id: string) {
  const colors = doc.getMap('sceneColors')
  const valid = (value: unknown) => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)
  const value = colors.has(id) ? colors.get(id) : doc.getArray<Y.Map<unknown>>('beats').toArray()
    .find(beat => beat.get('sceneId') === id && valid(beat.get('beatColor')))?.get('beatColor')
  return valid(value) ? String(value) : ''
}

const sceneHeadings = (doc: Y.Doc) => orderedBlocks(doc).filter(b => b.get('type') === 'Scene Heading')
const explicitLabel = (block: ScriptBlock) => String(block.get('sceneNumber') || '').trim()
const lockedNumbers = (doc: Y.Doc) => doc.getMap('meta').get('sceneNumberLocked') === true

// Visibility on the page is a separate preference. Every consumer of an assigned
// label, including production reports and exports, uses this same map.
export function sceneNumbers(doc: Y.Doc) {
  const headings = sceneHeadings(doc), meta = doc.getMap('meta')
  const reserved = new Set(headings.filter(b => !b.get('sceneNumberRemoved')).map(b => explicitLabel(b).toUpperCase()).filter(Boolean))
  const result = new Map<string, string>()
  let automatic = meta.get('autoSceneNumbers') !== false
  const initial = meta.get('initialSceneNumber')
  let position = BigInt(typeof initial === 'number' && Number.isSafeInteger(initial) && initial > 0 ? initial : 1)
  let next = position
  for (const block of headings) {
    const start = block.get('sceneNumberStart')
    if (typeof start === 'number' && Number.isSafeInteger(start) && start > 0) { position = next = BigInt(start); automatic = true }
    let label = explicitLabel(block)
    if (!block.get('sceneNumberRemoved')) {
      // Earlier imports retained explicit production labels without recording their blank neighbors.
      const legacyBlank = !meta.has('autoSceneNumbers') && (block.has('fdxIndex') || meta.has('fountainTitleFields'))
      if (!label && ((automatic && !legacyBlank) || block.get('sceneNumberAutomatic'))) {
        if (next < position) next = position
        while (reserved.has(String(next))) next++
        label = String(next++)
        reserved.add(label)
      }
      if (label) result.set(block.get('id'), label)
    }
    position++
  }
  return result
}

function clearSceneLabel(block: ScriptBlock) {
  for (const key of ['sceneNumber', 'sceneNumberRemoved', 'sceneNumberAutomatic', 'insertedSceneNumber']) {
    if (block.has(key)) block.delete(key)
  }
}

export function editSceneNumber(doc: Y.Doc, id: string, input: string, automatic = false): string {
  const block = sceneHeadings(doc).find(b => b.get('id') === id)
  if (!block) return 'Choose a scene first.'
  if (lockedNumbers(doc)) return 'Unlock production numbers before editing this label.'
  const label = input.trim().toUpperCase()
  if (label && !/^[\p{L}\p{N}][\p{L}\p{N}.-]{0,15}$/u.test(label)) return 'Use up to 16 letters, numbers, periods or hyphens.'
  const previous = sceneNumbers(doc)
  if (label && [...previous].some(([other, number]) => other !== id && number.toUpperCase() === label)) return 'That scene number is already in use.'
  doc.transact(() => {
    clearSceneLabel(block)
    if (label) block.set('sceneNumber', label)
    else if (automatic) block.set('sceneNumberAutomatic', true)
    else block.set('sceneNumberRemoved', true)
    if (!label && !automatic) {
      // A removed manual label may release a number that displaced nearby
      // automatic labels. Preserve those scenes when removing only this one.
      const after = sceneNumbers(doc)
      for (const heading of sceneHeadings(doc)) {
        const key = heading.get('id'), before = previous.get(key)
        if (key !== id && before && after.get(key) !== before) heading.set('sceneNumber', before)
      }
    }
  }, editorOrigin)
  return ''
}

export function removeSceneNumbers(doc: Y.Doc, fromScene?: string): string {
  if (lockedNumbers(doc)) return 'Unlock production numbers before removing a label.'
  if (fromScene !== undefined) return editSceneNumber(doc, fromScene, '')
  const meta = doc.getMap('meta')
  doc.transact(() => {
    meta.set('autoSceneNumbers', false)
    meta.delete('initialSceneNumber')
    for (const block of sceneHeadings(doc)) {
      clearSceneLabel(block)
      block.delete('sceneNumberStart')
      block.set('sceneNumberRemoved', true)
    }
  }, editorOrigin)
  return ''
}

// A restart belongs to its heading, so automatic labels continue through later
// inserts. A confirmed production resequence issues fixed labels and keeps the lock.
export function sequenceSceneNumbers(doc: Y.Doc, fromScene: string | undefined, start: number, replaceLocked = false): string {
  const headings = sceneHeadings(doc), meta = doc.getMap('meta'), locked = lockedNumbers(doc)
  const at = fromScene === undefined ? 0 : headings.findIndex(b => b.get('id') === fromScene)
  if (at < 0 || !headings.length) return 'Choose a scene first.'
  if (!Number.isSafeInteger(start) || start < 1 || !Number.isSafeInteger(start + headings.length - at - 1)) return 'Enter a positive whole starting number.'
  if (locked && !replaceLocked) return 'Confirm the resequence to replace locked production labels.'
  const labels = sceneNumbers(doc), prefix = headings.slice(0, at), suffix = headings.slice(at)
  const used = new Set(prefix.map(b => labels.get(b.get('id'))).filter(Boolean))
  for (let i = 0; i < suffix.length; i++) {
    if (used.has(String(start + i))) return 'Scene ' + (start + i) + ' appears earlier in the script. Choose a different starting number.'
  }
  doc.transact(() => {
    // Keep the earlier scenes exactly as issued even when an old override in the
    // suffix previously displaced one of their automatic numbers.
    for (const b of prefix) {
      const label = labels.get(b.get('id'))
      if (label && !explicitLabel(b)) b.set('sceneNumber', label)
      if (!label) b.set('sceneNumberRemoved', true)
    }
    if (!at) {
      meta.set('initialSceneNumber', start)
      meta.set('autoSceneNumbers', true)
    }
    if (!meta.has('autoSceneNumbers')) meta.set('autoSceneNumbers', true)
    suffix.forEach((b, i) => {
      clearSceneLabel(b)
      b.delete('sceneNumberStart')
      b.set('sceneNumber', String(start + i))
      if (at && !i) b.set('sceneNumberStart', start)
    })
  }, editorOrigin)
  return ''
}

export const elementKeys = ['General', 'Scene Heading', 'Action', 'Character', 'Parenthetical', 'Dialogue', 'Transition', 'Shot', 'Cast List', 'New Act']
export const defaultReturns: Record<string, string> = {
  General: 'General', 'Scene Heading': 'Action', Action: 'Action', Character: 'Dialogue',
  Parenthetical: 'Dialogue', Dialogue: 'Character', Transition: 'Scene Heading', Shot: 'Action',
  'Cast List': 'Action', 'New Act': 'Scene Heading', 'End of Act': 'New Act', Summary: 'Summary',
}
export const returnsOf = (doc: Y.Doc) => doc.getMap<string>('returnElements')
export const returnElement = (doc: Y.Doc, type: string) => returnsOf(doc).get(type) || defaultReturns[type] || 'Action'
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined
export function deleteSpan(line: string, caret: number, backwards: boolean) {
  const adjacent = backwards ? caret - 1 : caret
  const cluster = graphemes?.segment(line).containing(adjacent)
  if (cluster) return { start: cluster.index, end: cluster.index + cluster.segment.length }
  const unit = backwards ? Array.from(line.slice(0, caret)).pop() : Array.from(line.slice(caret))[0]
  return backwards ? { start: caret - (unit?.length || 0), end: caret } : { start: caret, end: caret + (unit?.length || 0) }
}
export const coverFields = [
  ['credit', 'Credit'], ['source', 'Source'], ['draftDate', 'Draft date'], ['contact', 'Contact'], ['copyright', 'Copyright'],
] as const
