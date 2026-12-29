import * as Y from 'yjs'
import { pdfChunkRoot } from './projectData'
import {blockCuts,moveCut} from './revisions'
import { blocksOf, type ScriptBlock } from './model'
import { anchorText, resolveAssetAnchor, type AssetAnchor } from './assets'
import { artworkBindings } from './artworkBindings'
import { noteRanges, type FeedbackSpan } from './feedback'

export const checkpointInterval = 10 * 60 * 1000
export const checkpointName = 'Automatic checkpoint'
export const beforeRestoreName = 'Before restore'
export type VersionEntry = { id: string; name: string; author: string; createdAt: string }

export function readSnapshot(bytes: Uint8Array) {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, bytes)
  return doc
}

export function sameSnapshot(a: Uint8Array, b: Uint8Array) {
  if (a.length === b.length && a.every((v, i) => v === b[i])) return true
  // A full update and a merged update can encode identical states differently.
  const left = readSnapshot(a), right = readSnapshot(b)
  try { return Y.equalSnapshots(Y.snapshot(left), Y.snapshot(right)) }
  finally { left.destroy(); right.destroy() }
}

// Undo just the changes from the selected revision to the current revision on a
// temporary doc. The resulting delta is a regular collaborative edit against
// the current script and preserves unaffected shared text and paragraph IDs.
export function restoreUpdate(current: Y.Doc, selected: Uint8Array) {
  const past = new Y.Doc({ gc: false })
  let undo: Y.UndoManager | undefined
  try {
    Y.applyUpdate(past, selected)
    const selectedBlocks = new Map(blocksOf(past).map(block => [block.get('id'), block] as const))
    const mentions = past.getMap<AssetAnchor & { asset: string }>('propMentions')
    const positions: { key: string; mark: AssetAnchor & { asset: string }; start: number; end: number }[] = []
    mentions.forEach((mark, key) => {
      const before = selectedBlocks.get(mark.blockId)?.get('text')
      const start = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(mark.from), past)
      const end = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(mark.to), past)
      if (before && start?.type === before && end?.type === before) positions.push({ key, mark, start: start.index, end: end.index })
    })

    const artLinks=artworkBindings(past)
    const savedArtRanges=new Map([...artLinks].filter(([,link])=>link.anchors.length).map(([id,link])=>[
      id,link.anchors.map(anchor=>{
        const block=selectedBlocks.get(anchor.blockId)
        return block&&resolveAssetAnchor(past,block,anchor)
      })
    ]))

    const selectedCuts=[...selectedBlocks.values()].flatMap(blockCuts)
    const notes = past.getArray<Y.Map<unknown>>('notes')
    const texts=new Map([...selectedBlocks].map(([id,b])=>[id,b.get('text')]))
    const savedRanges=new Map(notes.map(note=>[String(note.get('id')),noteRanges(past,note,texts)]))

    // PDF bytes are immutable and outlive document entries. Restore manifest rows
    // while retaining the bytes needed by other versions and open collaborators.
    const binary = past.getMap(pdfChunkRoot)
    undo = new Y.UndoManager(past, { ignoreRemoteMapChanges: true, deleteFilter:item => item.parent !== binary })
    Y.applyUpdate(past, Y.encodeStateAsUpdate(current))
    undo.undo()

    past.transact(() => {
      // Keep the workspace filename and its separate owner-controlled cloud title.
      const meta = past.getMap('meta'), original = current.getMap('meta')
      if (original.has('title')) {
        if (original.get('title') !== meta.get('title')) meta.set('title', original.get('title'))
      } else { meta.delete('title') }

      // When a deleted paragraph is revived, its new Y.Text IDs are the anchors
      // that peers can resolve after applying the restore delta.
      const blocks = new Map<string, ScriptBlock>(blocksOf(past).map(block => [block.get('id'), block]))
      for(const cut of selectedCuts){
        const block=blocks.get(cut.block)
        if(!block)continue
        const restored=Y.createRelativePositionFromTypeIndex(block.get('text'),cut.offset,-1)
        if(!Y.compareRelativePositions(Y.decodeRelativePosition(cut.anchor),restored))moveCut(cut,block,cut.offset)
      }
      for (const { key, mark, start, end } of positions) {
        const block = blocks.get(mark.blockId)
        const anchor = block && anchorText(block, start, end)
        if (!anchor || (JSON.stringify(anchor.from) === JSON.stringify(mark.from) && JSON.stringify(anchor.to) === JSON.stringify(mark.to))) continue
        const newKey = JSON.stringify([mark.blockId, anchor.from.item, anchor.to.item])
        mentions.delete(key)
        mentions.set(newKey, { ...mark, ...anchor })
      }
      for(const [id,ranges] of savedArtRanges){
        const link=artLinks.get(id)
        if(!link)continue
        const anchors=link.anchors.map((anchor,i)=>{
          const block=blocks.get(anchor.blockId),span=ranges[i]
          return (block&&span&&anchorText(block,span.start,span.end))||anchor
        })
        if(JSON.stringify(anchors)!==JSON.stringify(link.anchors))artLinks.set(id,{...link,anchors})
      }
      for (const note of notes) {
        const ranges=savedRanges.get(String(note.get('id')))
        if(!ranges?.length)continue
        const parts:FeedbackSpan[]=ranges.flatMap(r=>{
          const text=blocks.get(r.blockId)?.get('text')
          if(!text)return []
          return [{blockId:r.blockId,rangeStart:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,r.start,0)),
            rangeEnd:Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,r.end,-1))}]
        })
        if(!parts.length)continue
        const same=(a:unknown,b:Uint8Array)=>a instanceof Uint8Array && Y.compareRelativePositions(Y.decodeRelativePosition(a),Y.decodeRelativePosition(b))
        if(note.get('blockId')!==parts[0].blockId)note.set('blockId',parts[0].blockId)
        for(const k of ['rangeStart','rangeEnd'] as const)if(!same(note.get(k),parts[0][k]))note.set(k,parts[0][k])
        const old=note.get('parts') as FeedbackSpan[]|undefined
        if(old && (old.length!==parts.length || parts.some((v,i)=>v.blockId!==old[i].blockId || !same(old[i].rangeStart,v.rangeStart) || !same(old[i].rangeEnd,v.rangeEnd))))note.set('parts',parts)

      }
    })
    return Y.encodeStateAsUpdate(past, Y.encodeStateVector(current))
  } finally { undo?.destroy(); past.destroy() }
}
