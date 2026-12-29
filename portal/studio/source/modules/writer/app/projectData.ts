import * as Y from 'yjs'

export const pdfChunkRoot = 'documentPdfChunks'
export const pdfChunksOf = (doc: Y.Doc) => doc.getMap<Uint8Array>(pdfChunkRoot)

// Write portable copies without the backing bytes of deleted references.
// The live document keeps them so history and collaborative undo can restore it.
export function portableUpdate(doc: Y.Doc) {
  const original = Y.encodeStateAsUpdate(doc)
  const chunks = pdfChunksOf(doc)
  if (!chunks.size) return original
  const referenced = new Set<string>()
  doc.getMap<Y.Map<unknown>>('referenceDocuments').forEach(row => {
    if (row.get('kind') === 'pdf') referenced.add(String(row.get('pdfHash')))
  })
  const unused = [...chunks.keys()].filter(key => !referenced.has(key.split('.')[0]))
  if (!unused.length) return original
  const copy = new Y.Doc()
  try {
    Y.applyUpdate(copy, original)
    const copiedChunks = pdfChunksOf(copy)
    copy.transact(() => { for (const key of unused) copiedChunks.delete(key) })
    return Y.encodeStateAsUpdate(copy)
  } finally { copy.destroy() }
}

type Decoded = ReturnType<typeof Y.decodeUpdate>
type Struct = Decoded['structs'][number]

// The V1 wire header holds a client count, then a struct count, client and
// starting clock for each group. Each Yjs struct serializes its own contents.
// Keep original clocks and delete ranges so anchors survive a multi-packet copy.
function encodeParts(structs: Struct[], deleted?: Decoded['ds']) {
  const encoder = new Y.UpdateEncoderV1()
  const groups: Struct[][] = []
  for (const struct of structs) {
    const last = groups.at(-1)
    if (last?.[0].id.client === struct.id.client) last.push(struct)
    else groups.push([struct])
  }
  encoder.writeLen(groups.length)
  for (const group of groups) {
    encoder.writeLen(group.length)
    encoder.writeClient(group[0].id.client)
    encoder.writeLen(group[0].id.clock)
    for (const struct of group) struct.write(encoder, 0)
  }
  encoder.writeLen(deleted?.clients.size || 0)
  for (const [client, ranges] of deleted?.clients || []) {
    encoder.resetDsCurVal()
    encoder.writeClient(client)
    encoder.writeLen(ranges.length)
    for (const range of ranges) {
      encoder.writeDsClock(range.clock)
      encoder.writeDsLen(range.len)
    }
  }
  return encoder.toUint8Array()
}

export const maxPacketBytes = 1_300_000
export function splitProjectUpdate(bytes: Uint8Array) {
  if (bytes.length <= maxPacketBytes) return [bytes]
  const {structs, ds} = Y.decodeUpdate(bytes)
  const packets: Uint8Array[] = []
  function append(items: Struct[]) {
    if (!items.length) return
    const encoded = encodeParts(items)
    if (encoded.length <= maxPacketBytes) { packets.push(encoded); return }
    if (items.length === 1) throw Error('A single edit in this project exceeds the cloud packet limit.')
    const middle = Math.ceil(items.length / 2)
    append(items.slice(0, middle))
    append(items.slice(middle))
  }
  append(structs)
  if (ds.clients.size) {
    const deletes = encodeParts([], ds)
    if (deletes.length > maxPacketBytes) throw Error('This project has too many deleted ranges to copy.')
    packets.push(deletes)
  }
  return packets
}

// Read-only server projections can replay script state without retaining a
// second full copy of all PDF files. Empty values occupy exactly the same Yjs
// clocks as the immutable originals. They are never sent to a live client.
export function omitPDFContents(update: Uint8Array) {
  const {structs, ds} = Y.decodeUpdate(update)
  let changed = false
  for (const struct of structs) {
    if (struct instanceof Y.Item && (struct.parent as unknown) === pdfChunkRoot && struct.content instanceof Y.ContentBinary) {
      struct.content = new Y.ContentBinary(new Uint8Array())
      changed = true
    }
  }
  return changed ? encodeParts(structs, ds) : update
}

