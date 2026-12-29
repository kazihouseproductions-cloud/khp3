import * as Y from 'yjs'
import { catalog, listEntries, nameRange, normalizedName, removedEntries } from './catalog'
import { editorOrigin, orderedBlocks, type ScriptBlock } from './model'

// Each line is one identity. Spelling variants and recurring shorter names share it.
const propVocabulary = `Bat|cricket bat|baseball bat
Ball|cricket ball|tennis ball|football|soccer ball
Recorder|cassette recorder|tape recorder|field recorder
Bicycle|bike
Cassette|cassette tape
Tape|tapes
Radio|portable radio
Map|broadcast map
Key|keys|house key
Flashlight|torch
Phone|cell phone|cellphone|mobile phone|smartphone
Wallet
Backpack|rucksack
Bottle|water bottle
Glass|drinking glass
Mug|coffee mug
Cup|teacup
Book|storybook
Notebook
Pencil
Pen
Letter|envelope
Camera
Clock
Watch|wristwatch
Basket
Umbrella
Microphone|mic
Reel|tape reel
Rope
Lantern
Suitcase
Bag|shopping bag
Box|cardboard box
Jar|savings jar
Coin|coins
Ticket
Photo|photograph
Mirror|hand mirror
Brush|paintbrush
Bucket
Hammer
Scissors
Towel
Blanket
Plate
Bowl
Spoon
Fork
Knife
Bottle cap
Toy|stuffed toy
Doll
Kite
Remote|remote control
Headphones
Laptop
Tablet
Newspaper
Clipboard
Walkie-talkie
Whistle
Balloon
Drum
Flute
Violin
Guitar
Compass
Ring
Necklace
Candle
Gloves
Mask
Puppet
Oar|paddle
Paint can
Paint
Tripod
Sketchbook
Storyboard
Clapperboard|clapboard|film slate
Crayon
Marker|marker pen
Eraser
Ruler
Paint palette
Crowbar
Flash drive|USB drive
Lanyard
Stethoscope
Binoculars
Telescope
Magnifying glass
Megaphone
Thermos
Padlock
Screwdriver
Toolbox
Fishing rod
Badge|ID badge
Lunchbox|lunch box
ব্যাট
বল
বই
খাতা
কলম
পেন্সিল
চাবি
বোতল
ব্যাগ
বাক্স
ক্যামেরা
মোবাইল|ফোন
ছাতা
দড়ি|দড়ি
ঘুড়ি|ঘুড়ি
পুতুল
আয়না|আয়না
টর্চ
ঝুড়ি|ঝুড়ি
বাটি
চামচ
বাঁশি
মানচিত্র`
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').normalize('NFC')
const key = (s: string) => tidy(s).toLocaleLowerCase()
const title = (s: string) => s ? s[0].toLocaleUpperCase() + s.slice(1) : ''
const pair = (a: string,b: string) => JSON.stringify([a,b])
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const dictionary = new Map<string,string>(), labels = new Map<string,string>()
for (const line of propVocabulary.split('\n')) {
  const [label,...aliases] = line.split('|'), id = key(label)
  labels.set(id,label)
  for (const alias of [label,...aliases]) dictionary.set(key(alias),id)
}
const token = '[\\p{L}\\p{M}\\p{N}_]'
function matcher(terms: Iterable<string>, inflect = false) {
  const words = [...new Set(terms)].filter(Boolean).sort((a,b)=>b.length-a.length)
  if (!words.length) return null
  const patterns = words.map(w => {
    // The Bengali dotted letters have two Unicode spellings. Match the source
    // directly so every returned offset still indexes the original Y.Text.
    const literal=escape(w).replace(/ +/g,'\\s+')
      .replace(/ড়/g,'(?:ড়|ড়)').replace(/ঢ়/g,'(?:ঢ়|ঢ়)').replace(/য়/g,'(?:য়|য়)')
    if(!inflect)return literal
    if(/[bcdfghjklmnpqrstvwxyz]y$/i.test(w))return literal.slice(0,-1)+'(?:y|ies)'
    return literal+(/[\u0980-\u09ff]/.test(w)?'(?:গুলো|গুলি|টা|টি|টার|টির|গুলোতে|গুলিতে|গুলোর|গুলির)?':'(?:s|es)?')
  })
  return new RegExp('(?<!'+token+')('+patterns.join('|')+')(?!'+token+')','giu')
}
function lookupTerm(terms: Pick<Map<string,string>,'get'>, text: string) {
  const k=key(text)
  return terms.get(k) || (/ies$/.test(k)?terms.get(k.slice(0,-3)+'y'):undefined) || terms.get(k.replace(/(?:গুলোতে|গুলিতে|গুলোর|গুলির|গুলো|গুলি|টার|টির|টা|টি|es)$/u,'')) || terms.get(k.replace(/s$/,''))
}
const names = (doc: Y.Doc) => doc.getMap<string>('propNames')
const aliases = (doc: Y.Doc) => doc.getMap<string>('propTerms')
const overrides = (doc: Y.Doc) => doc.getMap<string>('propSceneVariants')
const manual = (doc: Y.Doc) => doc.getMap<boolean|'exact'>('propSceneLinks')
const hidden = (doc: Y.Doc) => doc.getMap<boolean>('propSceneExcluded')
export const propName = (doc: Y.Doc,id: string) => names(doc).get(id) || labels.get(id) || title(id)

export type AssetAnchor = { language?:string; blockId: string; from: ReturnType<typeof Y.relativePositionToJSON>; to: ReturnType<typeof Y.relativePositionToJSON>; quote: string }
export function anchorText(block: ScriptBlock, start: number, end: number): AssetAnchor | undefined {
  const text=block.get('text')
  if (start < 0 || start >= end || end > text.length) return
  return {blockId:block.get('id'),quote:text.toString().slice(start,end),
    from:Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text,start,0)),
    to:Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text,end,-1))}
}
export function resolveAssetAnchor(doc: Y.Doc, b: ScriptBlock, a: AssetAnchor) {
  if(!a?.from||!a.to)return
  const left=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(a.from),doc)
  const right=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(a.to),doc)
  if (!left || !right || left.type !== b.get('text') || right.type !== left.type || left.index >= right.index) return
  return {start:left.index,end:right.index}
}
type Mark = AssetAnchor & { asset: string }
const marks = (doc: Y.Doc) => doc.getMap<Mark>('propMentions')
export type Use = {sceneId:string; blockId:string; start?:number; end?:number; source:'text'|'tag'|'scene'}
export type Asset = {id:string; name:string; scenes:Map<string,Use[]>}
export type Person = {name:string; speaking:boolean; blockId:string}
export type Breakdown = {props:Map<string,Asset>; cast:Map<string,Map<string,Person>>; byScene:Map<string,Asset[]>; byBlock:Map<string,string>}
const direction = (t:string) => ['Action','Shot','General','Parenthetical'].includes(t)
// Only construction or handling verbs introduce new nouns. An already learned
// name can recur in ordinary dialogue without another introductory verb.
const handlingVerb=String.raw`picks? up|picked up|grabs?|grabbed|carry|carries|carried|holds?|held|hands? over|opens?|opened|puts? down|sets? down|unfolds?|unfolded|brandishes|lifts?|lifted|polishes|wields?`
const transferVerb=String.raw`(?:pass(?:es|ed)?|hands?|handed|bring|brings|brought|fetch(?:es|ed)?|give|gives|gave)(?:\s+(?:me|us|him|her|them))?`
const nounWords=String.raw`((?:[\p{L}\p{M}]+[ -]){0,3}[\p{L}\p{M}]+)`
const handle=new RegExp(String.raw`\b(?:${handlingVerb}|${transferVerb})\s+(?:a|an|the|my|your|our|his|her|their|its|this|that)\s+(?=${nounWords})`,'giu')
const stop = /\b(?:and|or|then|with|in|on|at|from|by|off|into|to|out|of|over|under|up|down|before|after|toward|towards|as|he|she|it|they|across|that|which|through|while|beside|against|please|back|here|there|again|now|right|quickly|gently|carefully|is|was|are|were|so|because|if|for|too|you|we|i|who|when|where|until)\b/i
const descriptors = /^(?:(?:old|new|small|large|little|big|shiny|red|blue|green|wooden|plastic|metal|silver|heavy|broken)\s+)+/i
const ignored = /^(?:eyes?|arms?|breath|hands?|heads?|hearts?|voice|face|nose|ears?|way|time|attention|doors?|floor|gaze|legs?|fingers?|mouth|shoulders?|balance|nerve|words?|thoughts?|other|room|rest|ground|place|things?|stuff|somebody|someone|ones?|people|friends?|children|child|kids?|family|moment|minute|second|break|chance|luck|hope|news|answers?|ideas?|looks?|advice|reasons?|permission|space|help|favor|favour|best|truth|love|respect|promise|seat|turn|point|opportunity|order|lesson|example|try|shot)$/i
// A frequent command or verb such as "watch" or "ring" needs noun context in
// speech. Multiword aliases ("wristwatch", "house key") remain unambiguous.
const ambiguousSpoken=/^(?:watch(?:es)?|rings?|books?|maps?|tapes?|keys?|phones?|brush(?:es)?|paints?|masks?|mirrors?|reels?|drums?|cups?|bowls?|bats?|glass(?:es)?|boxes|box|brush|spoons?|forks?|hammers?|clocks?|whistles?|rulers?|markers?|remote|ball|gloves?|mugs?|letters?|photos?|knives|knife|bottles?)$/i
const nounLead=/(?:\b(?:a|an|the|this|that|these|those|my|our|his|her|their|your|its|some|two|three|many|any|both|each|every|another|one|where['’]s)\s+(?:(?:old|new|small|large|little|big|lost|shiny|red|blue|green|wooden|plastic|metal|silver|gold|heavy|broken|spare|other|last|only|favorite|favourite|first|second|third|missing|wedding|pocket)\s+){0,3}|['’]s\s+|\b(?:bring|fetch|wearing|carrying|holding|collecting|collect|need|needs|want|find|found|bought|lost)\s+)$/i
const nounTail=/^\s+(?:is|was|are|were|fell|broke|gleams?|glows?|belongs?|tells?|lies|sits|stopped|ticked)\b/i
function spokenNoun(line:string,match:string,start:number,castNames:Map<string,string>,previousEnd:number){
  const value=key(match)
  const before=line.slice(Math.max(0,start-85),start)
  if(value==='বল')return /(?:একটা|একটি|এই|ওই|আমার|তোমার|লাল|সবুজ|নীল|ক্রিকেট|ফুট)\s*$/u.test(before)
  if(castNames.has(normalizedName(value)))return /(?:\b(?:a|an|the|my|his|her|our|their|your|this|that)|['’]s)\s+$/i.test(before)
  if(!ambiguousSpoken.test(value))return true
  const after=line.slice(start+match.length)
  if(nounLead.test(before)||nounTail.test(after))return true
  // In a list, a determiner can belong to several nouns: "my keys and watch".
  // "Take the keys and ring me" starts a second instruction instead.
  return previousEnd>=0&&/^(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)$/i.test(line.slice(previousEnd,start))
    && !/^\s+(?:me|him|her|us|them|it|out|your|the|that|this)\b/i.test(after)
}
const locks = (doc:Y.Doc) => doc.getMap<'present'|'hidden'>('sceneCast')
export function setPresence(doc:Y.Doc, scene:string, name:string, present:boolean) {
  const n=normalizedName(tidy(name)); if (!scene||!n) return
  doc.transact(()=>{
    if (present) { listEntries(doc,'Character').set(n,n); removedEntries(doc,'Character').delete(n) }
    locks(doc).set(pair(scene,n),present?'present':'hidden')
  })
}
export function learnProp(doc:Y.Doc, label:string) {
  const n=tidy(label), k=key(n)
  if (!n) return ''
  const existing=[...names(doc)].find(([,name])=>key(name)===k)?.[0]
  const id=existing || lookupTerm(aliases(doc),k) || lookupTerm(dictionary,k) || k
  if (!names(doc).has(id)) names(doc).set(id,labels.get(id) || title(n))
  aliases(doc).set(k,id)
  return id
}
export function addSceneProp(doc:Y.Doc,scene:string,label:string) {
  doc.transact(()=>{
    const base=learnProp(doc,label)
    if(!base) return
    const actual=sceneVariant(doc,scene,base)
    manual(doc).set(pair(scene,base),true);hidden(doc).delete(pair(scene,actual))
  })
}
// A production row can refer to either the base prop or a specific variant in this scene.
export function setProductionProp(doc:Y.Doc,scene:string,id:string,present:boolean){
  doc.transact(()=>{
    if(!names(doc).has(id))names(doc).set(id,propName(doc,id))
    if(present){
      manual(doc).set(pair(scene,id),sceneVariant(doc,scene,id)===id?true:'exact')
      hidden(doc).delete(pair(scene,id))
    }else removeSceneProp(doc,scene,id)
  },editorOrigin)
}
export function removeSceneProp(doc:Y.Doc,scene:string,id:string) {
  doc.transact(()=>{manual(doc).delete(pair(scene,id));hidden(doc).set(pair(scene,id),true)})
}
export function renameProp(doc:Y.Doc,id:string,label:string, inventory:Breakdown) {
  const n=tidy(label); if (!n) return 'Enter a prop name.'
  if ([...inventory.props.values()].some(p=>p.id!==id && key(p.name)===key(n)) || (dictionary.has(key(n)) && dictionary.get(key(n))!==id)) return 'Another prop already uses that name.'
  doc.transact(()=>{names(doc).set(id,n);aliases(doc).set(key(n),id)})
  return ''
}
export function nextPropVariant(doc:Y.Doc,baseName:string,inventory=assetsOf(doc)) {
  const label=baseName.trim().replace(/ \d+$/,'')
  const taken=new Set([...inventory.props.values()].map(a=>key(a.name)))
  let i=2;while(taken.has(key(label+' '+i)) || names(doc).has(key(label+' '+i))) i++
  return label+' '+i
}
function variant(doc:Y.Doc,id:string,inventory:Breakdown) {
  const n=nextPropVariant(doc,propName(doc,id),inventory), distinct=key(n)
  names(doc).set(distinct,n);aliases(doc).set(distinct,distinct);return distinct
}
function sceneVariant(doc:Y.Doc,scene:string,base:string) {
  let id=base
  const seen=new Set<string>()
  while(!seen.has(id)) {
    seen.add(id)
    const next=overrides(doc).get(pair(scene,id))
    if(!next) break
    id=next
  }
  return id
}
export function splitSceneProp(doc:Y.Doc,scene:string,id:string,inventory:Breakdown) {
  let distinct=''
  doc.transact(()=>{distinct=variant(doc,id,inventory);overrides(doc).set(pair(scene,id),distinct);hidden(doc).delete(pair(scene,distinct))})
  return distinct
}
export function tagProp(doc:Y.Doc,scene:string,label:string,a?:AssetAnchor,separate=false, inventory?:Breakdown) {
  return !!taggedPropId(doc,scene,label,a,separate,inventory)
}
export function taggedPropId(doc:Y.Doc,scene:string,label:string,a?:AssetAnchor,separate=false, inventory?:Breakdown) {
  let tagged=''
  const b=a && orderedBlocks(doc).find(b=>b.get('id')===a.blockId)
  if (a && (!b || !resolveAssetAnchor(doc,b,a))) return false
  doc.transact(()=>{
    const base=learnProp(doc,label); if (!base) return
    let id=base
    if (separate) id=variant(doc,base,inventory||assetsOf(doc))
    tagged=sceneVariant(doc,scene,id)
    hidden(doc).delete(pair(scene,tagged))
    if (a) {
      const anchorKey=JSON.stringify([a.blockId,a.from.item,a.to.item])
      marks(doc).set(anchorKey,{...a,asset:id})
      const term=key(a.quote)
      if (term.length<=80 && !dictionary.has(term) && !aliases(doc).has(term)) aliases(doc).set(term,base)
    } else manual(doc).set(pair(scene,id),true)
  });return tagged
}

function readBreakdown(doc:Y.Doc):Breakdown {
  const rows=orderedBlocks(doc), byBlock=new Map<string,string>(), byId=new Map(rows.map(b=>[b.get('id'),b]))
  const sceneIds=new Set<string>(), props=new Map<string,Asset>(), cast=new Map<string,Map<string,Person>>()
  let scene=''
  const castNames=new Map<string,string>()
  const removed=removedEntries(doc,'Character')
  for (const p of catalog(doc,'Character')) if (!removed.has(p.key)) castNames.set(p.key,p.name)
  for (const b of rows) {
    const txt=b.get('text').toString()
    if (b.get('type')==='Scene Heading') {scene=b.get('id');sceneIds.add(scene);cast.set(scene,new Map())}
    if (scene) byBlock.set(b.get('id'),scene)
    if (!direction(b.get('type'))) continue
    const intro=/(?:^|[.!?]\s+|,\s+)([A-Z][A-Z'-]{1,}(?: [A-Z][A-Z'-]{1,}){0,2})(?=\s*(?:\(\d|,|\s+(?:enters|walks|waits|sits|watches|stands|runs|picks|holds|arrives|turns|listens|waves|looks|smiles)\b))/g
    for(const m of txt.matchAll(intro)) {
      const n=m[1].replace(/^(?:A|AN|THE) /,'')
      if (!removed.has(n) && !['HE','SHE','THEY','WE','CUT','CAMERA','CLOSE','IT','DAY','NIGHT'].includes(n) && !dictionary.has(key(n))) castNames.set(n,n)
    }
  }
  const terms=new Map(dictionary)
  const explicitTerms=aliases(doc)
  for (const [k,id] of explicitTerms) terms.set(k,id)
  // Learn the uninflected spelling when another passage confirms it. This lets
  // a writer tag দোতারাটা first, without guessing stems of proper names.
  const stems=new Map<string,string>()
  for(const [k,id] of explicitTerms){
    const stem=k.replace(/(?:গুলোতে|গুলিতে|গুলোর|গুলির|গুলো|গুলি|টার|টির|টা|টি)$/u,'')
    if(stem!==k&&stem.length>1&&!terms.has(stem))stems.set(stem,id)
  }
  const confirm=matcher(stems.keys())
  if(confirm)for(const row of rows)for(const m of row.get('text').toString().matchAll(confirm)){
    const stem=key(m[0]);terms.set(stem,stems.get(stem)!)
  }
  const legacy=doc.getArray<Y.Map<unknown>>('breakdownTags').toArray()
  for (const t of legacy) {
    const name=String(t.get('name')||'')
    if(t.get('category')==='Props' && name) terms.set(key(name),lookupTerm(terms,name)||key(name))
    if(t.get('category')==='Cast' && name && !removed.has(normalizedName(name))) castNames.set(normalizedName(name),normalizedName(name))
  }
  const banglaHandling=/(?:একটা|একটি|এই|ওই|সেই|একখানা)\s+(?:(?:ছোট|বড়|বড়|পুরনো|পুরানো|নতুন|লাল|নীল|সবুজ|সোনালী)\s+)*([\p{Script=Bengali}\p{M}]+)\s+(?:(?:হাতে|তুলে|বের|ধরে|সাথে|সঙ্গে)\s+)?(?:নেয়|নেয়|নিল|নেন|নাও|নিয়ে|নিয়ে|নিলেন|ধরে|ধরল|তোলে|তুলল|রাখে|রাখল|আনে|আনল|দেয়|দেয়|দিল|বানায়|বানায়|বানাল|খোলে|খুলল|দেখায়|দেখায়|দেখাল)(?![\p{L}\p{M}])/gu
  // A handled noun phrase introduces a reusable term. Match its later mentions in other scenes, too.
  for(const b of rows) if(byBlock.has(b.get('id')) && (direction(b.get('type'))||['Dialogue','Lyrics'].includes(b.get('type')))) {
    const text=b.get('text').toString()
    for(const m of text.matchAll(banglaHandling)){const word=key(m[1]);if(word&&!lookupTerm(terms,word)&&!castNames.has(normalizedName(word)))terms.set(word,word)}
    for(const m of text.matchAll(handle)) {
      const phrase=key(m[1].split(stop)[0].trim().replace(descriptors,''))
      if (!phrase || phrase.length>60 || ignored.test(phrase) || castNames.has(normalizedName(phrase)) || terms.has(phrase)) continue
      const words=phrase.split(' '), last=words[words.length-1]
      if (ignored.test(last) || words.some(w=>/^(?:is|are|was|his|hers|her|their|a|an|the)$/.test(w))) continue
      const known=lookupTerm(terms,last)
      terms.set(phrase,known||phrase)
    }
  }
  const chars=matcher(castNames.keys()), propPattern=matcher(terms.keys(),true)
  const marksByBlock=new Map<string,{asset:string;start:number;end:number}[]>()
  for(const m of marks(doc).values()) {
    const b=byId.get(m.blockId), r=b && resolveAssetAnchor(doc,b,m)
    if (!r) continue
    const items=marksByBlock.get(m.blockId)||[];items.push({asset:m.asset,...r});marksByBlock.set(m.blockId,items)
  }
  const getAsset=(id:string) => {
    let asset=props.get(id)
    if(!asset) {asset={id,name:propName(doc,id),scenes:new Map()};props.set(id,asset)}
    return asset
  }
  for(const id of names(doc).keys()) getAsset(id)
  const use=(base:string,u:Use,exact=false) => {
    const id=exact?base:sceneVariant(doc,u.sceneId,base)
    if(hidden(doc).get(pair(u.sceneId,id))) return
    const asset=getAsset(id), mentions=asset.scenes.get(u.sceneId)||[]
    if (!mentions.some(m=>m.blockId===u.blockId && m.start===u.start && m.end===u.end)) mentions.push(u)
    asset.scenes.set(u.sceneId,mentions)
  }
  const person=(sceneId:string,n:string,speaking:boolean,blockId:string) => {
    const sceneCast=cast.get(sceneId)
    if(!sceneCast || removed.has(n) || locks(doc).get(pair(sceneId,n))==='hidden') return
    if(!sceneCast.has(n) || speaking && !sceneCast.get(n)?.speaking) sceneCast.set(n,{name:castNames.get(n)||n,speaking,blockId})
  }
  for(const b of rows) {
    const blockId=b.get('id'),sceneId=byBlock.get(blockId)
    if(!sceneId) continue
    const type=b.get('type'), line=b.get('text').toString()
    const explicit=marksByBlock.get(blockId)||[]
    for(const m of explicit) use(m.asset,{sceneId,blockId,start:m.start,end:m.end,source:'tag'})
    if(type==='Character') {
      const n=normalizedName(nameRange(line,'Character').name)
      if(n) person(sceneId,n,true,blockId)
    }
    const isDirection=direction(type)
    const spoken=type==='Dialogue'||type==='Lyrics'
    if(!isDirection&&!spoken)continue
    if(isDirection && chars) for(const m of line.matchAll(chars)) {
      const n=normalizedName(m[0])
      if (['VOICE','MAN','WOMAN','BOY','GIRL','MOTHER','FATHER','NARRATOR'].includes(n) && m[0]!==n) continue
      person(sceneId,n,false,blockId)
    }
    let previousSpokenEnd=-1
    if(propPattern) for(const m of line.matchAll(propPattern)) {
      const id=lookupTerm(terms,m[0]),start=m.index!,end=start+m[0].length
      if(!id || explicit.some(v=>v.start<end && start<v.end))continue
      if(spoken){
        if(!lookupTerm(explicitTerms,m[0]) && !spokenNoun(line,m[0],start,castNames,previousSpokenEnd))continue
        previousSpokenEnd=end
      }
      use(id,{sceneId,blockId,start,end,source:'text'})
    }
  }
  for(const [k,state] of locks(doc)) {
    const [sceneId,n]=JSON.parse(k)
    if(state==='present') person(sceneId,n,false,sceneId)
  }
  for(const [k,on] of manual(doc)) {
    const [sceneId,id]=JSON.parse(k)
    if(on && sceneIds.has(sceneId)) use(id,{sceneId,blockId:'',source:'scene'},on==='exact')
  }
  for(const t of legacy) {
    const blockId=String(t.get('blockId')||''), sceneId=byBlock.get(blockId)||String(t.get('sceneId')||'')
    if(!sceneIds.has(sceneId)) continue
    const n=String(t.get('name')||'')
    if(t.get('category')==='Props' && n) use(lookupTerm(terms,n)||key(n),{sceneId,blockId,source:'tag'})
    if(t.get('category')==='Cast' && n) person(sceneId,normalizedName(n),false,blockId||sceneId)
  }
  const byScene=new Map<string,Asset[]>()
  for(const a of props.values()) for(const s of a.scenes.keys()) {
    const arr=byScene.get(s)||[];arr.push(a);byScene.set(s,arr)
  }
  for(const arr of byScene.values()) arr.sort((a,b)=>a.name.localeCompare(b.name))
  return {props,cast,byScene,byBlock}
}

// Selection and presence updates render frequently. Rebuild only after shared document content changes.
const cache=new WeakMap<Y.Doc,{value?:Breakdown}>()
export function assetsOf(doc:Y.Doc) {
  let entry=cache.get(doc)
  if(!entry) {
    entry={};cache.set(doc,entry)
    const current=entry
    doc.on('beforeObserverCalls',(txn:Y.Transaction)=>{if(txn.changed.size) current.value=undefined})
  }
  return entry.value ||= readBreakdown(doc)
}
