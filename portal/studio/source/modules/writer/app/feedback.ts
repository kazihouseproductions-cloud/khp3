import {studioImage} from "./studioMedia.ts"
import * as Y from 'yjs'
import {artworkUploads,contentWriter,writableDiscussion} from './threadActors'
import {imageOrigin,artworkById} from './visualAssets'
import { blocksOf, editorOrigin, orderedBlocks, type ScriptBlock } from './model'

export type FeedbackSelection = { text?:Y.Text; blockId: string; start?: number; end?: number; parts?: FeedbackSelection[] }
export type FeedbackSpan = {blockId:string;rangeStart:Uint8Array;rangeEnd:Uint8Array}
export type FeedbackAnchor = { blockId: string; quote: string; rangeStart?: Uint8Array; rangeEnd?: Uint8Array; parts?: FeedbackSpan[] }
export type FeedbackRequest =
  | { kind: 'compose'; anchor: FeedbackAnchor | null }
  | { kind: 'thread'; id: string }
  | { kind: 'block'; blockId: string }
export type FeedbackAuthor = { name?: string; email?: string; id?:string } | null | undefined
export type ThreadRange = { id: string; start: number; end: number }
export type FeedbackMode = 'threads' | 'bubbles' | 'hidden'
export type FeedbackSide = 'left' | 'right'
export type DraftImage = {id:string; name:string; src:string; sourceImageId?:string}
export type FeedbackImage = DraftImage & {messageId:string; author:string; authorId?:string; added:number}
export type FeedbackMessage = { id: string; body: string; author: string; authorEmail: string; authorId?:string; createdAt: string; images: FeedbackImage[] }
export type FeedbackThread = FeedbackMessage & {
  sceneDiscussion?:boolean
  resolved: boolean
  replies: FeedbackMessage[]
  source: { label: string; quote: string; selection: FeedbackSelection | null }
}
export const highlightColors = [
  { name: 'Yellow', color: '#f9e79c' },
  { name: 'Green', color: '#cfe6bd' },
  { name: 'Blue', color: '#c7e0f3' },
  { name: 'Pink', color: '#f3cccc' },
] as const

type Fields = Y.Map<unknown>
const notesOf = (doc: Y.Doc) => doc.getArray<Fields>('notes')
// A shared collection lets two collaborators post the first reply to a legacy note concurrently.
const repliesOf = (doc: Y.Doc) => doc.getArray<Fields>('noteReplies')
const field = (map: Fields, name: string) => String(map.get(name) ?? '')
const clampIndex = (index: number, length: number) => Math.min(length, Math.max(0, Math.trunc(index)))

export function applyHighlight(text: Y.Text, start: number, end: number, color: string | null) {
  if (!text.doc || !Number.isFinite(start) || !Number.isFinite(end)) return false
  if (color !== null && !/^#[\da-f]{6}$/i.test(color)) return false
  const left = clampIndex(Math.min(start, end), text.length)
  const right = clampIndex(Math.max(start, end), text.length)
  if (left === right) return false
  text.doc.transact(() => text.format(left, right - left, { highlight: color }), editorOrigin)
  return true
}

export function captureFeedbackAnchor(doc: Y.Doc, selection: FeedbackSelection | null): FeedbackAnchor | null {
  if (!selection) return null
  const texts = new Map(blocksOf(doc).map(block=>[block.get('id'),block.get('text')]))
  const pieces:FeedbackSpan[]=[], excerpts:string[]=[]
  for(const part of selection.parts || [selection]){
    const text=part.text??texts.get(part.blockId)
    if(!text || part.start===undefined || part.end===undefined) continue
    const start=clampIndex(Math.min(part.start,part.end),text.length), end=clampIndex(Math.max(part.start,part.end),text.length)
    if(!(end>start))continue
    excerpts.push(text.toString().slice(start,end))
    pieces.push({blockId:part.blockId,rangeStart:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,start,0)),
      rangeEnd:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,end,-1))})
  }
  if(!pieces.length)return texts.has(selection.blockId)?{blockId:selection.blockId,quote:texts.get(selection.blockId)!.toString()}:null
  return {...pieces[0],quote:excerpts.join('\n'),...(pieces.length>1 ? {parts:pieces} : {})}
}

export function readSpan(doc:Y.Doc, text:Y.Text, from:unknown, to:unknown) {
  if (!(from instanceof Uint8Array) || !(to instanceof Uint8Array)) return null
  try {
    const start = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(from), doc)
    const end = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(to), doc)
    return start && end && start.type === text && end.type === text && start.index < end.index
      ? { start: start.index, end: end.index } : null
  } catch { return null }
}
export function resolvedRange(doc:Y.Doc,note:Fields,text:Y.Text) {return readSpan(doc,text,note.get('rangeStart'),note.get('rangeEnd'))}

export function noteRanges(doc:Y.Doc,note:Fields,texts:Map<string,Y.Text>) {
  const saved=note.get('parts') as FeedbackSpan[] | undefined
  const parts=Array.isArray(saved)?saved:[{blockId:field(note,'blockId'),rangeStart:note.get('rangeStart'),rangeEnd:note.get('rangeEnd')}]
  return parts.flatMap(part=>{
    const text=texts.get(part.blockId), range=text && readSpan(doc,text,part.rangeStart,part.rangeEnd)
    return range ? [{blockId:part.blockId,...range}] : []
  })
}

export function openThreadRanges(doc: Y.Doc,textOf=(b:ScriptBlock):Y.Text=>b.get('text')): Map<string, ThreadRange[]> {
  const result = new Map<string, ThreadRange[]>()
  const texts = new Map(blocksOf(doc).toArray().map(block => [block.get('id'), textOf(block)]))
  for (const note of notesOf(doc)) {
    if(!isScriptNote(note))continue
    if (note.get('resolved')) continue
    const parts=noteRanges(doc,note,texts), first=field(note,'blockId')
    if(!parts.length && texts.has(first))parts.push({blockId:first,start:0,end:0})
    for(const part of parts){
      const ranges=result.get(part.blockId)??[]
      ranges.push({id:field(note,'id'),start:part.start,end:part.end});result.set(part.blockId,ranges)
    }
  }
  return result
}

function newMessage(doc:Y.Doc,body: string, me: FeedbackAuthor) {
  if(process.env.KHP_AUTH)me={name:parent.qStudio.actor,id:parent.qStudio.actorId}
  const entry = new Y.Map<unknown>()
  const email = me?.email?.trim() || ''
  entry.set('id', crypto.randomUUID())
  entry.set('body', body.trim())
  entry.set('author', me?.name?.trim() || email || 'Writer')
  entry.set('authorEmail', email)
  const authorId=me?.id||email.toLowerCase()||contentWriter(doc)?.id
  if(authorId)entry.set('authorId',authorId)
  entry.set('createdAt', new Date().toISOString())
  return entry
}

const attachmentsOf = (doc:Y.Doc) => doc.getMap<FeedbackImage>('feedbackAttachments')
export const isFeedbackImage = (image:DraftImage) => !!image.id && studioImage(image.src)
const findNote = (doc: Y.Doc, id: string) => notesOf(doc).toArray().find(note => note.get('id') === id)

function saveImage(doc:Y.Doc, messageId:string, image:DraftImage, me:FeedbackAuthor) {
  const store=attachmentsOf(doc)
  if(image.sourceImageId&&[...store.values()].some(row=>row.messageId===messageId&&row.sourceImageId===image.sourceImageId))return
  const id=image.sourceImageId?'linked:'+JSON.stringify([messageId,image.sourceImageId]):image.id
  const authorId=me?.id||me?.email?.trim().toLowerCase()||contentWriter(doc)?.id
  const author=me?.name?.trim()||me?.email?.trim()||'Writer',added=Date.now()
  store.set(id,{...image,id,messageId,author,...(authorId?{authorId}:{}),added})
  artworkUploads(doc).set(id,{imageId:id,messageId,name:image.name,author,authorId:authorId||'',added,...(image.sourceImageId?{sourceImageId:image.sourceImageId}:{})})
}

export function saveMessageImages(doc:Y.Doc,messageId:string,images:DraftImage[],me:FeedbackAuthor){
  if(!messageId||!writableDiscussion(doc))return
  for(const image of images.filter(isFeedbackImage))doc.transact(()=>saveImage(doc,messageId,image,me),imageOrigin)
}

// Each encoded image must fit in a single cloud update. Put the comment and first
// image in the same undo step, then send each additional image independently.
function appendMessage(doc:Y.Doc, collection:Y.Array<Fields>, entry:Fields, images:DraftImage[], me:FeedbackAuthor,onStored?:(id:string)=>void) {
  let id=''
  doc.transact(()=>{
    collection.push([entry])
    id=field(entry,'id')
    if(images[0])saveImage(doc,id,images[0],me)
    onStored?.(id)
  },images.length ? imageOrigin : null)
  for (const image of images.slice(1)) doc.transact(()=>saveImage(doc,id,image,me),imageOrigin)
  return id
}

export function postThread(doc: Y.Doc, anchor: FeedbackAnchor | null, body: string, me: FeedbackAuthor, images:DraftImage[]=[],sceneDiscussion=false): string | null {
  const valid=images.filter(isFeedbackImage)
  if (!body.trim() && !valid.length) return null
  if(!writableDiscussion(doc))return null
  const entry = newMessage(doc,body, me)
  for (const [key, value] of Object.entries(anchor ?? { blockId: '', quote: '' })) entry.set(key, value)
  entry.set('resolved', false)
  if(sceneDiscussion)entry.set('sceneDiscussion',true)
  return appendMessage(doc,notesOf(doc),entry,valid,me)
}

export function postReply(doc: Y.Doc, id: string, body: string, me: FeedbackAuthor, images:DraftImage[]=[],onStored?:(id:string)=>void) {
  const note = findNote(doc, id),valid=images.filter(isFeedbackImage)
  if (!note || note.get('resolved') || (!body.trim() && !valid.length)) return false
  if(!writableDiscussion(doc))return false
  const entry = newMessage(doc,body, me)
  entry.set('threadId', id)
  appendMessage(doc,repliesOf(doc),entry,valid,me,onStored)
  return true
}

export function attachFeedbackImage(doc:Y.Doc, threadId:string, messageId:string, image:DraftImage, me:FeedbackAuthor) {
  const note=findNote(doc,threadId)
  if(!writableDiscussion(doc)||!note || note.get('resolved') || !isFeedbackImage(image))return false
  if(messageId!==threadId && !repliesOf(doc).toArray().some(r=>field(r,'id')===messageId && field(r,'threadId')===threadId))return false
  doc.transact(()=>saveImage(doc,messageId,image,me),imageOrigin)
  return true
}

export function setThreadResolved(doc: Y.Doc, id: string, resolved: boolean) {
  if(writableDiscussion(doc))findNote(doc, id)?.set('resolved', resolved)
}

export function ownFeedback(message: FeedbackMessage, me: FeedbackAuthor) {
  if(process.env.KHP_AUTH)return !!message.authorId && message.authorId===parent.qStudio.actorId
  const normalized = (value?: string) => value?.trim().toLowerCase() || ''
  if (message.authorEmail) return normalized(message.authorEmail) === normalized(me?.email)
  return [me?.name, me?.email].some(value => value && normalized(value) === normalized(message.author))
}

export function editThreadBody(doc: Y.Doc, id: string, original: string, body: string, me: FeedbackAuthor) {
  const note = findNote(doc, id)
  if (!writableDiscussion(doc)||!note || !body.trim() || field(note, 'body') !== original || !ownFeedback(messageOf(note), me)) return false
  note.set('body', body.trim())
  return true
}

function messageOf(row: Fields, images?:Map<string,FeedbackImage[]>): FeedbackMessage {
  return {
    id: field(row, 'id'), body: field(row, 'body'), author: field(row, 'author') || field(row, 'authorEmail') || 'Writer',
    authorEmail: field(row, 'authorEmail'), authorId:field(row,'authorId')||undefined, createdAt: field(row, 'createdAt'), images: images?.get(field(row,'id')) || [],
  }
}

export function isScriptNote(n:Fields){
  return !n.get('sceneDiscussion') && !['flow','sceneflow'].includes(String(n.get('source')||n.get('module')||'').toLowerCase()) && !n.get('clipId')
}
export function feedbackThreads(doc: Y.Doc, includeScene=false): FeedbackThread[] {
  const blocks = new Map<string, { block: ScriptBlock; scene: number; order: number }>()
  let scene = 0
  for (const [order, block] of orderedBlocks(doc).entries()) {
    if (block.get('type') === 'Scene Heading') scene++
    blocks.set(block.get('id'), { block, scene, order })
  }
  const texts=new Map([...blocks].map(([id,b])=>[id,b.block.get('text')]))
  const images=new Map<string,FeedbackImage[]>()
  for(const stored of attachmentsOf(doc).values()) {
    if(!stored||!isFeedbackImage(stored))continue
    const source=artworkById(doc).get(stored.sourceImageId||stored.id)
    const image=source?{...stored,src:source.src,name:source.title?.trim()||source.name}:stored
    const rows=images.get(image.messageId) ?? []
    rows.push(image);images.set(image.messageId,rows)
  }
  for(const rows of images.values())rows.sort((a,b)=>a.added-b.added || a.id.localeCompare(b.id))
  const replies = new Map<string, FeedbackMessage[]>()
  for (const reply of repliesOf(doc)) {
    const threadId = field(reply, 'threadId')
    const list = replies.get(threadId) ?? []
    list.push(messageOf(reply,images))
    replies.set(threadId, list)
  }
  return notesOf(doc).toArray().filter(n=>isScriptNote(n)||includeScene&&n.get("sceneDiscussion")).sort((a, b) => {
    const order = (note: Fields) => blocks.get(field(note, 'blockId'))?.order ?? Number.MAX_SAFE_INTEGER
    return order(a) - order(b)
  }).map(note => {
    const message = messageOf(note,images)
    const parts=noteRanges(doc,note,texts)
    const blockId = parts[0]?.blockId || field(note, 'blockId'), info = blocks.get(blockId)
    let label = blockId ? 'Original paragraph removed' : 'Entire screenplay'
    let quote = field(note, 'quote')
    let selection: FeedbackSelection | null = null
    if (info) {
      const text = info.block.get('text'), line = text.toString()
      const range=parts[0]
      selection = range ? (parts.length>1?{...range,parts}:range) : {blockId}
      label = [info.scene ? 'Scene ' + info.scene : '', info.block.get('type')].filter(Boolean).join(' · ')
      if (range) quote = line.slice(range.start, range.end)
      else if (note.has('rangeStart')) label += ' · Passage removed'
      else quote = line || quote
    }
    return { ...message, sceneDiscussion:!!note.get('sceneDiscussion'), resolved: !!note.get('resolved'), replies: replies.get(message.id) ?? [], source: { label, quote, selection } }
  })
}
