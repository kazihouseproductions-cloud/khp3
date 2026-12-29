import {passageBlock} from './languageVersions'
import * as Y from 'yjs'
import {attributed,blockCuts,moveCut,recordCut,type Revision} from './revisions'
import { nameRange, normalizedName } from './catalog'
import { insertAfterBlock, makeBlock, orderedBlocks, type ScriptBlock } from './model'

export type SpeechOption = { value: string; label: string; kind: 'extension' | 'direction' }
export type SpeechHint = { start: number; end: number; query: string; choices: SpeechOption[] }
const fold = (s: string) => s.toLowerCase().replace(/[.\s()'’_-]/g, '')
const codes = [
  ['V.O.', 'Voice-over'],
  ['O.S.', 'Off-screen'],
  ['O.C.', 'Off-camera'],
  ["CONT'D", 'Continued'],
] as const
const directions = ['beat', 'whispering', 'softly', 'laughing', 'under her breath', 'under his breath', 'to herself', 'to himself']

const sameColumn = (a: ScriptBlock, b: ScriptBlock) =>
  a.get('dualGroup') === b.get('dualGroup') && (!a.get('dualGroup') || a.get('dualSide') === b.get('dualSide'))

export function characterFor(rows: ScriptBlock[], block: ScriptBlock) {
  for (let i = rows.indexOf(block); i >= 0; i--) {
    const candidate = rows[i]
    if (!sameColumn(block, candidate)) break
    if (candidate.get('type') === 'Character') return candidate.get('text').toString().trim() ? candidate : undefined
    if (!['Parenthetical', 'Dialogue'].includes(candidate.get('type'))) break
  }
}

export function speechHint(doc: Y.Doc, block: ScriptBlock, caret: number): SpeechHint | undefined {
  const type = block.get('type')
  if (!['Character', 'Parenthetical', 'Dialogue'].includes(type)) return
  const line = block.get('text').toString()
  const open = line.slice(0, caret).match(/\(([^()\n]*)$/)
  if (!open || open.index === undefined || open[1].length > 100) return
  if (type === 'Character' && !line.slice(0, open.index).trim()) return
  const after = line.slice(caret)
  if (after && !after.startsWith(')')) return
  const start = open.index, end = caret + (after.startsWith(')') ? 1 : 0)
  const query = fold(open[1]), rows = orderedBlocks(doc)
  const choices = new Map<string, SpeechOption>()
  const add = (value: string, label: string, kind: SpeechOption['kind']) => {
    const folded = fold(value)
    if (!folded || choices.has(folded) || !(folded.startsWith(query) || fold(label).startsWith(query))) return
    choices.set(folded, { value, label, kind })
  }
  if (characterFor(rows, block)) {
    for (const [code, label] of codes) add(code, label, 'extension')
    for (const extension of (doc.getMap('meta').get('fdxList.Extension') as string[] || [])) {
      const value = extension.replace(/^\(|\)$/g, '').trim()
      add(value, 'Character extension', 'extension')
    }
    for (const other of rows) if (other !== block && other.get('type') === 'Character') {
      for (const match of other.get('text').toString().matchAll(/\(([^()]+)\)/g)) add(match[1].trim(), 'Character extension', 'extension')
    }
  }
  if (type === 'Parenthetical' && !line.slice(0, start).trim() && !line.slice(end).trim()) {
    for (const other of rows) if (other !== block && other.get('type') === 'Parenthetical') {
      const previous = other.get('text').toString().match(/^\(([^()\n]{1,90})\)$/)?.[1]
      if (previous) add(previous, 'Direction', 'direction')
    }
    for (const value of directions) add(value, 'Direction', 'direction')
  }
  if (choices.size) return { start, end, query, choices: [...choices.values()].slice(0, 12) }
}

function nextBlock(doc: Y.Doc, block: ScriptBlock) {
  const rows = orderedBlocks(doc)
  const next = rows[rows.indexOf(block) + 1]
  return next && sameColumn(block, next) ? next : undefined
}

function addFollowing(doc: Y.Doc, block: ScriptBlock, type: string, text: string) {
  const added = makeBlock(type, text)
  if (block.get('dualGroup')) {
    added.set('dualGroup', block.get('dualGroup'))
    added.set('dualSide', block.get('dualSide'))
  }
  insertAfterBlock(doc, block, added)
  return added
}

export function followingDialogue(doc: Y.Doc, block: ScriptBlock) {
  const rows = orderedBlocks(doc)
  let previous = block, i = rows.indexOf(block) + 1
  if (block.get('type') === 'Character') {
    while (rows[i]?.get('type') === 'Parenthetical' && sameColumn(block, rows[i])) previous = rows[i++]
  }
  const next = rows[i]
  return next?.get('type') === 'Dialogue' && sameColumn(block, next) ? next : addFollowing(doc, previous, 'Dialogue', '')
}

// Split only the dialogue text after the caret. The left paragraph and its markup stay in place.
export function startParenthetical(doc: Y.Doc, block: ScriptBlock, caret: number, revision?: Revision,textOf=(b:ScriptBlock):Y.Text=>b.get('text'),keepBlocks=false) {
  const text = textOf(block), type = block.get('type')
  if (type === 'Dialogue' && !text.length) {
    block.set('type', 'Parenthetical')
    text.insert(0, '()', attributed({},revision))
    return block
  }
  if (type === 'Dialogue' && caret === 0) {
    const rows = orderedBlocks(doc), added = makeBlock('Parenthetical', '')
    if (block.get('dualGroup')) { added.set('dualGroup', block.get('dualGroup')); added.set('dualSide', block.get('dualSide')) }
    insertAfterBlock(doc, rows[rows.indexOf(block) - 1], added)
    textOf(added).insert(0,'()',attributed({},revision))
    return added
  }
  const note = addFollowing(doc, block, 'Parenthetical', '')
  textOf(note).insert(0,'()',attributed({},revision))
  if (type === 'Dialogue' && caret < text.length) {
    const tailBlock = addFollowing(doc, note, 'Dialogue', ''), tail=textOf(tailBlock)
    const shifted=blockCuts(passageBlock(block,textOf(block))).filter(c=>c.offset>caret)
    let offset = 0
    for (const run of text.toDelta()) {
      const end = offset + run.insert.length
      if (end > caret) tail.insert(tail.length, run.insert.slice(Math.max(0, caret - offset)), run.attributes || {})
      offset = end
    }
    for(const cut of shifted)moveCut(cut,passageBlock(tailBlock,textOf(tailBlock)),cut.offset-caret)
    text.delete(caret, text.length - caret)
  }
  return note
}

export function finishParenthetical(doc: Y.Doc, block: ScriptBlock, revision?: Revision,textOf=(b:ScriptBlock):Y.Text=>b.get('text'),keepBlocks=false) {
  const text = textOf(block)
  if (/^\s*\(?\s*\)?\s*$/.test(text.toString())) {
    const next = nextBlock(doc, block)
    if (next?.get('type') === 'Dialogue') {
      if(revision)recordCut(passageBlock(block,textOf(block)),0,text.length,revision)
      for(const c of blockCuts(passageBlock(block,textOf(block))))moveCut(c,passageBlock(next,textOf(next)),0)
      const blocks = doc.getArray<ScriptBlock>('blocks')
      if(keepBlocks)text.delete(0,text.length);else blocks.delete(blocks.toArray().indexOf(block), 1)
      return next
    }
    if (text.length) removeText(block,0,text.length,revision,textOf)
    block.set('type', 'Dialogue')
    return block
  }
  encloseNote(text,revision)
  return followingDialogue(doc, block)
}
function removeText(block:ScriptBlock,start:number,length:number,revision?:Revision,textOf=(b:ScriptBlock):Y.Text=>b.get('text')){
  if(!length)return
  if(revision)recordCut(passageBlock(block,textOf(block)),start,start+length,revision)
  textOf(block).delete(start,length)
}
export function encloseNote(text: Y.Text, revision?: Revision) {
  if (!text.toString().startsWith('(')) text.insert(0, '(',attributed({},revision))
  if (!text.toString().endsWith(')')) text.insert(text.length, ')',attributed({},revision))
}

export function applySpeechChoice(doc: Y.Doc, block: ScriptBlock, hint: SpeechHint, choice: SpeechOption, revision?: Revision,textOf=(b:ScriptBlock):Y.Text=>b.get('text'),keepBlocks=false) {
  const text = textOf(block)
  if (choice.kind === 'direction') {
    removeText(block,hint.start,hint.end-hint.start,revision,textOf)
    text.insert(hint.start, '(' + choice.value + ')',attributed({},revision))
    return { block: finishParenthetical(doc, block, revision,textOf,keepBlocks), caret: 0 }
  }
  const cue = characterFor(orderedBlocks(doc), block)
  if (!cue) return
  const cueText = textOf(cue)
  // Edit only the marked fragment so dialogue, inline formatting and other cue extensions survive.
  let start = hint.start
  if (block.get('type') === 'Dialogue' && text.toString()[start - 1] === ' ' &&
    (hint.end === text.length || text.toString()[hint.end] === ' ')) start--
  removeText(block,start,hint.end-start,revision,textOf)
  const existing = [...cueText.toString().matchAll(/\(([^()]+)\)/g)]
  const already = existing.some(m => fold(m[1]) === fold(choice.value))
  if (!already) {
    const delivery = (s: string) => ['vo','os','oc'].includes(fold(s))
    const previous = delivery(choice.value) && existing.find(m => delivery(m[1]))
    if (previous) {
      removeText(cue,previous.index!,previous[0].length,revision,textOf)
      cueText.insert(previous.index!, '(' + choice.value + ')',attributed({},revision))
    } else {
      const pos = cue === block ? hint.start : cueText.length
      const space = pos && !/\s/.test(cueText.toString()[pos - 1]) ? ' ' : ''
      cueText.insert(pos, space + '(' + choice.value + ')',attributed({},revision))
    }
  }
  if (block === cue) {
    const trimmed = cueText.toString().trimEnd().length
    if (trimmed < cueText.length) removeText(cue,trimmed,cueText.length-trimmed,revision,textOf)
    return { block: followingDialogue(doc, cue), caret: 0 }
  }
  if (block.get('type') === 'Parenthetical' && !text.toString().trim()) return { block: finishParenthetical(doc, block, revision,textOf,keepBlocks), caret: 0 }
  return { block, caret: start }
}

/** Read the current exchange only. A third voice needs a new exchange before guessing resumes. */
export function alternateSpeaker(rows: ScriptBlock[], dialogue: ScriptBlock, excluded: { has(key: string): boolean }) {
  if (dialogue.get('type') !== 'Dialogue' || dialogue.get('dualGroup') || !dialogue.get('text').toString().trim()) return ''
  const voices: string[] = []
  let spoke = false
  for (let i = rows.indexOf(dialogue); i >= 0; i--) {
    const row = rows[i], type = row.get('type'), text = row.get('text').toString().trim()
    if (row.get('dualGroup')) break
    if (type === 'Dialogue') { if (text) spoke = true; continue }
    if (type === 'Parenthetical' || (type === 'Action' && (!spoke || !text))) continue
    if (type !== 'Character' || !spoke || !text) break
    const name = normalizedName(nameRange(text, 'Character').name)
    if (!name || excluded.has(name)) break
    voices.push(name)
    if (voices.length === 3) break
    spoke = false
  }
  if (voices.length < 2 || voices[0] === voices[1] || (voices[2] && voices[2] !== voices[0])) return ''
  return voices[1]
}
