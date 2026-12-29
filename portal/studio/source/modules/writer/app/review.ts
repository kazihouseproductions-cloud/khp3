import * as Y from 'yjs'
import { blocksOf, editorOrigin, insertAfterBlock, makeBlock, orderedBlocks, type ScriptBlock } from './model'

export const ruleNames = {
  cue: 'Character without dialogue', orphan: 'Dialogue without a character', repeat: 'Consecutive dialogue',
  whitespace: 'Leading space', empty: 'Empty element',
}
export type Rule = keyof typeof ruleNames
export type Finding = { id: string; type: string; text: string; rule: Rule; scene: string }
export function scanScript(doc: Y.Doc) {
  const rows = orderedBlocks(doc), findings: Finding[] = []
  let scene = 'Opening', speaker = false
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], type = row.get('type'), text = row.get('text').toString()
    const add = (rule: Rule) => findings.push({ id: row.get('id'), type, text, rule, scene })
    if (type === 'Scene Heading') scene = text || 'Untitled scene'
    if (!text.trim() && rows.length > 1 && row.get('fountainKind') !== 'page') add('empty')
    else if (/^[ \t]/.test(text) && text.trim()) add('whitespace')
    if (type === 'Character') {
      let next = i + 1
      while (rows[next]?.get('type') === 'Parenthetical') next++
      if (rows[next]?.get('type') !== 'Dialogue' && text.trim()) add('cue')
      speaker = !!text.trim()
    } else if (type === 'Dialogue') {
      if (text.trim() && !speaker) add('orphan')
      else if (text.trim() && rows[i-1]?.get('type') === 'Dialogue') add('repeat')
    } else if (type !== 'Parenthetical') speaker = false
  }
  return findings
}
export const corrections: Record<Rule, string> = {
  cue: 'Insert dialogue', orphan: 'Insert character cue', repeat: 'Join dialogue', whitespace: 'Trim leading space', empty: 'Remove empty element',
}
export function fixFinding(doc: Y.Doc, finding: Finding) {
  if (!scanScript(doc).some(f => f.id === finding.id && f.rule === finding.rule)) return
  const rows = orderedBlocks(doc), i = rows.findIndex(b => b.get('id') === finding.id)
  const b = rows[i], text = b.get('text'), physical = blocksOf(doc)
  let caret: ScriptBlock | undefined
  doc.transact(() => {
    if (finding.rule === 'whitespace') text.delete(0, text.toString().match(/^[ \t]+/)![0].length)
    if (finding.rule === 'empty' && rows.length > 1) physical.delete(physical.toArray().indexOf(b), 1)
    if (finding.rule === 'cue' || finding.rule === 'orphan') {
      let at = finding.rule === 'orphan' ? i - 1 : i
      if (finding.rule === 'cue') while (rows[at + 1]?.get('type') === 'Parenthetical') at++
      caret = makeBlock(finding.rule === 'cue' ? 'Dialogue' : 'Character')
      if (b.get('dualGroup')) { caret.set('dualGroup', b.get('dualGroup')); caret.set('dualSide', b.get('dualSide')) }
      insertAfterBlock(doc, rows[at], caret)
    }
    if (finding.rule === 'repeat' && rows[i-1]?.get('type') === 'Dialogue') {
      const prev = rows[i-1].get('text')
      if (prev.length && text.length && !/\s$/.test(prev.toString()) && !/^\s/.test(text.toString())) prev.insert(prev.length, ' ')
      for (const run of text.toDelta()) prev.insert(prev.length, run.insert, run.attributes || {})
      physical.delete(physical.toArray().indexOf(b), 1)
    }
  }, editorOrigin)
  return caret?.get('id')
}
export const reviewBookmarks = (doc: Y.Doc) => doc.getMap<string>('bookmarks')
export function toggleBookmark(doc: Y.Doc, id: string) {
  const marks = reviewBookmarks(doc), row = orderedBlocks(doc).find(b => b.get('id') === id)
  if (!row) return
  if (marks.has(id)) marks.delete(id)
  else marks.set(id, row.get('text').toString().slice(0, 100) || row.get('type'))
}
