import { importFDX, importFountain } from './formats'
import { getRows } from './model'
import { readWordSections } from './documentImport'

export type TranslationBlock = { id:string; type:string; sourceText:string; translatedText:string }
type Incoming = { text:string; source?:string; type?:string; scene?:number }
export type ImportedTranslation = { rows:Incoming[]; kind:'paired'|'script'|'plain'; headings?:string[] }
export type MappedTranslation = { id:string; text:string; from?:string; method:'Source match'|'Screenplay order'|'Passage order'|'Choose passage'|'Manual' }
const normalized=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu,'')
const heading=(text:string)=>/^\s*(?:\d+[\s).:-]*)?(?:INT\.?\s*\/\s*EXT|I\/E|INT|EXT)[.\s-]/i.test(text)
const cue=(text:string)=>{const value=text.replace(/\s*\([^)]*\)\s*$/,'').trim();return value.length>0&&value.length<65&&/[A-Z]/.test(value)&&value===value.toUpperCase()&&!/[.!?]$/.test(value)}
const english=(locale:string)=>locale.toLowerCase().split('-')[0]==='en'
const bangla=(locale:string)=>locale.toLowerCase().split('-')[0]==='bn'

function bilingualRows(lines:string[], sourceLocale:string, targetLocale:string):Incoming[] {
  const forward=english(sourceLocale)&&bangla(targetLocale)
  if(!forward&&!(bangla(sourceLocale)&&english(targetLocale)))return []
  const pairs:Incoming[]=[]
  let runs:{bn:boolean;lines:string[]}[]=[]
  const flush=()=>{
    for(let i=0;i+1<runs.length;i+=2){
      const first=runs[i],second=runs[i+1]
      const en=first.bn?second:first,bn=first.bn?first:second
      const original=forward?en:bn,translated=forward?bn:en
      pairs.push({source:original.lines.join(' '),text:translated.lines.join(' ')})
    }
    runs=[]
  }
  const append=(bn:boolean,text:string)=>{
    if(!text.trim())return
    if(runs.at(-1)?.bn===bn)runs.at(-1)!.lines.push(text.trim())
    else runs.push({bn,lines:[text.trim()]})
  }
  for(const line of lines){
    if(heading(line)||cue(line)){flush();continue}
    const at=line.search(/[\u0980-\u09ff]/)
    if(at>0&&/[a-z]{2,}/i.test(line.slice(0,at))){
      append(false,line.slice(0,at));append(true,line.slice(at))
    }else if(at>=0){
      const split=line.match(/^(.+[.!?।…])\s+([A-Za-z].*)$/u)
      if(split){append(true,split[1]);append(false,split[2])}else append(true,line)
    }else append(false,line)
  }
  flush()
  return pairs
}
export function readTranslationText(text:string, sourceLocale:string, targetLocale:string):ImportedTranslation {
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n').map(line=>line.trim()).filter(Boolean)
  if(!lines.length)throw Error('The translation is empty.')
  if(lines.length>10000)throw Error('Import one scene or a smaller set of passages at a time.')
  if(lines.every(line=>line.includes('\t'))){
    const rows=lines.map(line=>{const [source,...parts]=line.split('\t');return {source:source.trim(),text:parts.join('\t').trim()}}).filter(row=>row.source&&row.text)
    if(rows[0]&&/^(source|id|original)( text)?$/i.test(rows[0].source)&&/^(translation|target)( text)?$/i.test(rows[0].text))rows.shift()
    return {rows,kind:'paired'}
  }
  const pairs=bilingualRows(lines,sourceLocale,targetLocale)
  if(pairs.length)return {rows:pairs,kind:'paired'}
  return {rows:lines.map(value=>({text:value})),kind:'plain'}
}
export async function readTranslationFile(file:File,sourceLocale:string,targetLocale:string):Promise<ImportedTranslation>{
  if(file.size>20*1024*1024)throw Error('Choose a file smaller than 20 MB.')
  const ext=file.name.split('.').at(-1)?.toLowerCase()
  if(ext==='pdf'||file.type==='application/pdf'){const {pdfTranslationText}=await import('./pdfTranslation');return readTranslationText(await pdfTranslationText(file),sourceLocale,targetLocale)}
  if(ext==='docx'){
    const paragraphs=await readWordSections(file)
    if(paragraphs.length>10000)throw Error('Import one scene or a smaller set of passages at a time.')
    // Production Word scripts often wrap a single speech across several Word
    // paragraphs. Bound it by cue, scene and body margins before pairing languages.
    const groups:string[][]=[]
    let group:string[]=[],last:Element|string=''
    const flush=()=>{if(group.length)groups.push(group);group=[]}
    for(const row of paragraphs){
      const role=row.tableRow||(/character/i.test(row.style)||row.left>2200&&row.right<1000?'cue':
        /dialog/i.test(row.style)||row.right>=1200||row.left>=850?'dialogue':'body')
      if(role==='cue'||heading(row.text)||cue(row.text)){flush();last='';continue}
      if(last!==role)flush()
      last=role;group.push(row.text)
    }
    flush()
    const pairs=groups.flatMap(lines=>bilingualRows(lines,sourceLocale,targetLocale))
    if(pairs.length)return {rows:pairs,kind:'paired'}
    return readTranslationText(paragraphs.map(row=>row.text).join('\n'),sourceLocale,targetLocale)
  }
  if(ext==='fdx'||ext==='fountain'){
    const body=await file.text(),temp=ext==='fdx'?importFDX(body):importFountain(body)
    try{
      const headings:string[]=[];let scene=-1
      const rows=getRows(temp).filter(row=>row.text.trim()).map(row=>{
        if(row.type==='Scene Heading'){scene++;headings.push(row.text)}
        return {text:row.text,type:row.type,scene}
      })
      if(!rows.length)throw Error('No screenplay passages were found.')
      return {rows,kind:'script',headings}
    }finally{temp.destroy()}
  }
  if(ext!=='txt'&&ext!=='tsv'&&ext!=='md')throw Error('Choose a PDF, Word, Fountain, FDX, text or TSV file.')
  return readTranslationText(await file.text(),sourceLocale,targetLocale)
}

export function mapTranslation(input:ImportedTranslation,blocks:TranslationBlock[],selected:Set<string>):MappedTranslation[] {
  const targets=blocks.filter(row=>selected.has(row.id)&&row.sourceText.trim())
  const initial=(row:Incoming):MappedTranslation=>({id:'',text:row.text,from:row.source,method:'Choose passage'})
  if(input.kind==='plain'){
    if(targets.length===1)return [{...initial(input.rows[0]),id:targets[0].id,text:input.rows.map(row=>row.text).join('\n'),method:'Passage order'}]
    return input.rows.map((row,i)=>targets.length===input.rows.length?{...initial(row),id:targets[i].id,method:'Passage order'}:initial(row))
  }
  if(input.kind==='paired'){
    const lookup=new Map<string,TranslationBlock[]>(),ids=new Map(blocks.map(block=>[block.id,block]))
    for(const block of blocks){const key=normalized(block.sourceText);if(key)lookup.set(key,[...(lookup.get(key)||[]),block])}
    const counts=new Map<string,number>()
    for(const row of input.rows){const key=normalized(row.source||'');counts.set(key,(counts.get(key)||0)+1)}
    const used=new Set<string>(), result:MappedTranslation[]=[]
    for(const row of input.rows){
      const key=normalized(row.source||''), candidates=lookup.get(key)||[]
      // If repeated source lines lack enough occurrences to disambiguate them,
      // leave the choice to the reviewer rather than borrowing another scene.
      const target=ids.get(row.source||'')||((candidates.length===1||candidates.length===counts.get(key))?
        candidates.find(block=>!used.has(block.id)):undefined)
      if(target&&!used.has(target.id)){
        used.add(target.id)
        if(selected.has(target.id))result.push({...initial(row),id:target.id,method:'Source match'})
      }else result.push(initial(row))
    }
    return result
  }

  // Anchor on matching scene headings where possible. Only propose positional
  // matches inside a scene and element type with the same number of paragraphs.
  const localHeadings:string[]=[],sourceScenes=new Map<string,number>()
  let scene=-1
  for(const row of blocks){
    if(row.type==='Scene Heading'){scene++;localHeadings.push(row.sourceText)}
    sourceScenes.set(row.id,scene)
  }
  const incomingHeadings=input.headings||[],sceneMap=new Map<number,number>(),claimed=new Set<number>()
  incomingHeadings.forEach((title,i)=>{
    const matches=localHeadings.map((local,index)=>normalized(local)===normalized(title)?index:-1).filter(index=>index>=0)
    if(matches.length===1&&!claimed.has(matches[0])){sceneMap.set(i,matches[0]);claimed.add(matches[0])}
  })
  if(incomingHeadings.length===localHeadings.length)incomingHeadings.forEach((_,i)=>{if(!sceneMap.has(i)&&!claimed.has(i))sceneMap.set(i,i)})
  const key=(scene:number|undefined,type:string|undefined)=>String(scene)+'/'+type
  const sourceGroups=new Map<string,TranslationBlock[]>(),incomingGroups=new Map<string,Incoming[]>()
  const withinScene=incomingHeadings.length>0
  for(const block of blocks.filter(row=>row.sourceText.trim())){const k=key(withinScene?sourceScenes.get(block.id):-1,block.type);sourceGroups.set(k,[...(sourceGroups.get(k)||[]),block])}
  for(const row of input.rows){const k=key(row.scene,row.type);incomingGroups.set(k,[...(incomingGroups.get(k)||[]),row])}
  const selectedTypes=new Set(targets.map(row=>row.type)),result:MappedTranslation[]=[]
  for(const row of input.rows){
    if(!selectedTypes.has(row.type||''))continue
    const localScene=withinScene&&row.scene!==-1?sceneMap.get(row.scene!):-1
    const peers=incomingGroups.get(key(row.scene,row.type))!,local=sourceGroups.get(key(localScene,row.type))||[]
    const target=local.length===peers.length?local[peers.indexOf(row)]:undefined
    if(!target)result.push(initial(row))
    else if(selected.has(target.id))result.push({...initial(row),id:target.id,method:'Screenplay order'})
  }
  return result
}

// Source phrases and unchanged headings/cues serve as anchors in a translated PDF.
export function mapPdfTranslation(body:string,blocks:TranslationBlock[],selected:Set<string>,source:string,target:string){
  const lines=body.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  const known=new Map<string,number[]>()
  blocks.forEach((b,i)=>{const key=normalized(b.sourceText);if(key)known.set(key,[...(known.get(key)||[]),i])})
  const pairs:Incoming[]=[],remaining:string[]=[]
  for(const line of lines){
    const cols=line.split('\t').map(s=>s.trim()).filter(Boolean)
    if(cols.length===2){
      const hit=cols.findIndex(value=>known.has(normalized(value)))
      if(hit>=0){pairs.push({source:cols[hit],text:cols[1-hit]});continue}
    }
    remaining.push(line)
  }
  const mapped=mapTranslation({rows:pairs,kind:'paired'},blocks,selected)
  if(!remaining.length)return mapped
  const parsed=readTranslationText(remaining.join('\n'),source,target)
  if(parsed.kind==='paired'){
    const rows=mapTranslation(parsed,blocks,selected)
    if(rows.some(r=>r.id))return [...mapped,...rows]
  }
  // Also handles Latin-script language pairs and target-only scenes with original speaker cues.
  const result:MappedTranslation[]=[...mapped]
  let previous=-1,pending:string[]=[]
  function flush(next:number){
    if(!pending.length)return
    const prior=blocks[previous]
    const between=blocks.slice(previous+1,next).filter(b=>selected.has(b.id)&&b.sourceText.trim())
    if(prior&&selected.has(prior.id)&&!['Character','Scene Heading'].includes(prior.type)){
      result.push({id:prior.id,text:pending.join(' '),from:prior.sourceText,method:'Source match'})
    }else if(between.length===1)result.push({id:between[0].id,text:pending.join(' '),method:'Screenplay order'})
    else for(const [i,text] of pending.entries())result.push(between.length===pending.length?{id:between[i].id,text,method:'Passage order'}:{id:'',text,method:'Choose passage'})
    pending=[]
  }
  for(let i=0;i<remaining.length;i++){
    let phrase='',hit=-1,end=i
    for(let j=i;j<Math.min(i+10,remaining.length);j++){
      phrase+=remaining[j]
      const matches=known.get(normalized(phrase))?.filter(n=>n>previous)
      if(matches?.length===1||matches?.[0]===previous+1){hit=matches[0];end=j}
    }
    if(hit<0){pending.push(remaining[i]);continue}
    flush(hit);previous=hit;i=end
  }
  flush(blocks.length)
  return result
}
