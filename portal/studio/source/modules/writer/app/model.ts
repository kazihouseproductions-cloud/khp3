import * as Y from 'yjs'

export type ScriptBlock = {
  get(key: 'id' | 'type'): string
  get(key: 'text'): Y.Text
} & Y.Map<unknown>
export type BlockRow = { id: string; type: string; text: string }
export const editorOrigin = 'screenplay-editor'
export const paragraphTypes = ['Scene Heading', 'Action', 'Character', 'Dialogue', 'Parenthetical', 'Transition', 'Shot', 'General', 'Cast List', 'New Act', 'End of Act', 'Summary', 'Centered'] as const

export function makeBlock(type: string, text = '', id = crypto.randomUUID() as string): ScriptBlock {
  const block = new Y.Map<unknown>()
  block.set('id', id)
  block.set('type', type)
  block.set('text', new Y.Text(text))
  return block as ScriptBlock
}

export function blocksOf(doc: Y.Doc): Y.Array<ScriptBlock> {
  return doc.getArray<ScriptBlock>('blocks')
}

export function getRows(doc: Y.Doc): BlockRow[] {
  return orderedBlocks(doc).map(block => ({
    id: String(block.get('id')), type: String(block.get('type')), text: String(block.get('text') ?? ''),
  }))
}

export function setBlockType(doc: Y.Doc, id: string, type: string) {
  const block = blocksOf(doc).toArray().find(block => block.get('id') === id)
  if (block && block.get('type') !== type) doc.transact(() => block.set('type', type), editorOrigin)
}

type BlockSlot = { id: string; token?: string }
export const slotsOf = (doc: Y.Doc) => doc.getArray<BlockSlot>('blockOrder')

// Keep the original shared paragraphs alive while their order changes. New paragraphs
// without a slot travel with their physical predecessor, including concurrent inserts.
function layout(doc: Y.Doc) {
  const raw = blocksOf(doc).toArray()
  const byId = new Map(raw.map(block => [block.get('id'), block]))
  const slots = slotsOf(doc).toArray()
  const indices = new Map<string, number>()
  slots.forEach((slot, index) => {
    const block = byId.get(slot.id)
    if (block && block.get('orderToken') === slot.token && !indices.has(slot.id)) indices.set(slot.id, index)
  })
  if (!indices.size) return { rows: raw, indices }
  const prefix: ScriptBlock[] = [], groups = new Map<string, ScriptBlock[]>()
  let group = prefix
  for (const block of raw) {
    const id = block.get('id')
    if (indices.has(id)) { group = []; groups.set(id, group) }
    group.push(block)
  }
  const rows = prefix.slice()
  for (const id of indices.keys()) rows.push(...groups.get(id)!)
  return { rows, indices }
}

export function orderedBlocks(doc: Y.Doc): ScriptBlock[] {
  return slotsOf(doc).length ? layout(doc).rows : blocksOf(doc).toArray()
}

export function insertAfterBlock(doc: Y.Doc, previous: ScriptBlock | undefined, block: ScriptBlock) {
  const raw = blocksOf(doc)
  raw.insert(previous ? raw.toArray().indexOf(previous) + 1 : 0, [block])
}

export function addScene(doc: Y.Doc, anchorId?: string, side: 'before' | 'after' = 'after'): string {
  const rows = orderedBlocks(doc)
  const anchor = rows.findIndex(block => block.get('id') === anchorId)
  let at = anchor
  if (anchor < 0) at = rows.length
  else if (side === 'after') {
    for (at = anchor + 1; at < rows.length && rows[at].get('type') !== 'Scene Heading'; at++) {}
  }
  const id = crypto.randomUUID()
  doc.transact(() => insertAfterBlock(doc, rows[at - 1], makeBlock('Scene Heading', '', id)), editorOrigin)
  return id
}

// Inserted paragraphs inherit a physical predecessor until they have an explicit
// slot. Record their displayed position before moving or deleting that predecessor.
function materializeBlockOrder(doc:Y.Doc,rows:ScriptBlock[],indices:Map<string,number>){
  const slots=slotsOf(doc)
  let right=slots.length
  for(let i=rows.length-1;i>=0;){
    const known=indices.get(rows[i].get('id'))
    if(known!==undefined){right=known;i--;continue}
    const last=i
    while(i>=0&&!indices.has(rows[i].get('id')))i--
    slots.insert(right,rows.slice(i+1,last+1).map(block=>{
      const token=block.get('orderToken')
      return typeof token==='string'?{id:block.get('id'),token}:{id:block.get('id')}
    }))
  }
}

/** A scene consists of its heading and following paragraphs in production order. */
export function deleteScene(doc:Y.Doc,id:string):string|null {
  const {rows:ordered,indices}=layout(doc)
  const start=ordered.findIndex(block=>block.get('id')===id&&block.get('type')==='Scene Heading')
  if(start<0)return null
  let end=start+1
  while(end<ordered.length&&ordered[end].get('type')!=='Scene Heading')end++
  const removed=new Set(ordered.slice(start,end).map(block=>block.get('id')))
  const previous=ordered.slice(0,start).reverse().find(block=>block.get('type')==='Scene Heading')||ordered[start-1]
  let next=ordered[end]?.get('id')||previous?.get('id')||''
  doc.transact(()=>{
    const slots=slotsOf(doc),raw=blocksOf(doc)
    if(slots.length)materializeBlockOrder(doc,ordered,indices)
    for(let i=slots.length-1;i>=0;i--)if(removed.has(slots.get(i).id))slots.delete(i,1)
    // The physical array can differ from the visible order after a card move.
    const physical=raw.toArray()
    for(let i=physical.length-1;i>=0;){
      if(!removed.has(physical[i].get('id'))){i--;continue}
      const last=i
      while(i>=0&&removed.has(physical[i].get('id')))i--
      raw.delete(i+1,last-i)
    }
    if(!raw.length){next=crypto.randomUUID();raw.push([makeBlock('Action','',next)])}
  },editorOrigin)
  return next
}

export function moveScene(doc: Y.Doc, id: string, targetId: string, side: 'before' | 'after'): boolean {
  const { rows, indices } = layout(doc)
  const headings = rows.flatMap((block, i) => block.get('type') === 'Scene Heading' ? [i] : [])
  const source = headings.findIndex(i => rows[i].get('id') === id)
  const target = headings.findIndex(i => rows[i].get('id') === targetId)
  if (source < 0 || target < 0 || source === target) return false
  const start = headings[source], end = headings[source + 1] ?? rows.length
  const boundary = headings[target + (side === 'after' ? 1 : 0)] ?? rows.length
  if (boundary === start || boundary === end) return false
  const slots = slotsOf(doc)
  doc.transact(() => {
    materializeBlockOrder(doc,rows,indices)
    const positioned = layout(doc).indices
    const insertAt = boundary < rows.length ? positioned.get(rows[boundary].get('id'))! : slots.length
    const token = crypto.randomUUID()
    const moving = rows.slice(start, end)
    const old = moving.map(block => positioned.get(block.get('id'))!)
    for (const block of moving) block.set('orderToken', token)
    slots.insert(insertAt, moving.map(block => ({ id: block.get('id'), token })))
    for (let i = old.length - 1; i >= 0; i--) slots.delete(old[i] + (old[i] >= insertAt ? moving.length : 0), 1)
  }, editorOrigin)
  return true
}

const isSpeechBody = (block: ScriptBlock | undefined) => block?.get('type') === 'Dialogue' || block?.get('type') === 'Parenthetical'

export function toggleDualDialogue(doc: Y.Doc, id: string): boolean {
  const rows = orderedBlocks(doc)
  const at = rows.findIndex(block => block.get('id') === id)
  if (at < 0) return false
  const existing = rows[at].get('dualGroup')
  if (existing) {
    doc.transact(() => {
      for (const block of rows) if (block.get('dualGroup') === existing) {
        block.delete('dualGroup')
        block.delete('dualSide')
      }
    }, editorOrigin)
    return true
  }
  let speech = at
  while (speech > 0 && isSpeechBody(rows[speech])) speech--
  if (rows[speech].get('type') !== 'Character') return false
  const endOfSpeech = (cue: number) => {
    let end = cue + 1
    while (isSpeechBody(rows[end])) end++
    return end
  }
  let first = speech, second = endOfSpeech(speech)
  if (isSpeechBody(rows[speech - 1])) {
    let previous = speech - 1
    while (previous > 0 && isSpeechBody(rows[previous])) previous--
    if (rows[previous].get('type') === 'Character' && !rows[previous].get('dualGroup')) {
      first = previous
      second = speech
    }
  }
  if (rows[second]?.get('type') !== 'Character') return false
  const end = endOfSpeech(second)
  const members = rows.slice(first, end)
  if (members.some(block => block.get('dualGroup'))) return false
  const groupId = crypto.randomUUID()
  doc.transact(() => {
    members.forEach((block, index) => {
      block.set('dualGroup', groupId)
      block.set('dualSide', first + index < second ? 0 : 1)
    })
  }, editorOrigin)
  return true
}
