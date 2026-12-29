import type * as Y from 'yjs'
import {nameRange,normalizedName,parseSceneHeading} from './catalog'
import {activeDepartments,departmentName} from './departments'
import {presentationName} from './assetNames'
import {feedbackThreads} from './feedback'
import {languageOptions,languagePassage,originalLanguage} from './languageVersions'
import {pageRange,screenplayLayout,type Entry} from './sceneLayout'
import {sceneSynopsis} from './sceneSynopsis'
import {cellValue,productionStage} from './sheetData'
import {visualInventory} from './visualAssets'
import {propLocationIndex} from './propLocations'
import type {ReportCell,ReportTable} from './reportWorkbook'

export type EpisodeSource={id:string;title:string;doc:Y.Doc;number:number}
export type ReportActors={actorName:(episodeId:string,actorKey:string,localName:string)=>string;actorIdentity:(episodeId:string,actorKey:string,localName:string)=>string}
export type ReportRole={id:string;name:string;actorId:string;actor:string;assigned:boolean;scenes:Set<string>}
export type ReportLine={id:string;scene:string;type:string;text:string;speaker:string;page:string;number:string;missing:boolean}
export type ReportRow={parts:ReportLine[][]}
export type PacketEpisode={id:string;name:string;rows:ReportRow[];roles:ReportRole[];a4:boolean;language:string;unavailable:boolean}
export type PacketMode='full'|'scenes'|'dialogue'
export const packetModes:Record<PacketMode,string>={full:'Full script',scenes:'Actor’s scenes',dialogue:'Dialogue only'}
export type PacketPart={episode:string;a4:boolean;language:string;rows:ReportRow[];selectedRoles:Set<string>;missing:number}
const words=(text:string)=>text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}’'-]*/gu)?.length||0
export const sourceLanguage='@original'
export function reportRoles(episode:EpisodeSource,aliases:ReportActors){
  const {items}=visualInventory(episode.doc),mapping=episode.doc.getMap<string>('castPerformers')
  const result:ReportRole[]=[]
  const departments=activeDepartments(episode.doc)
  if(!departments.includes('Cast'))return result
  for(const a of items.values())if(a.category==='Cast'){
    const performer=departments.includes('Actors')&&items.get(mapping.get(a.key)||'')
    const assigned=!!performer&&performer.category==='Actors'
    const actor=assigned?aliases.actorName(episode.id,performer.key,performer.name):presentationName(a.name)
    const actorId=assigned?'actor:'+aliases.actorIdentity(episode.id,performer.key,performer.name):'role:'+normalizedName(a.name)
    result.push({id:a.key,name:a.name,actorId,actor,assigned,scenes:new Set(a.scenes)})
  }
  return result
}
export function packetEpisode(episode:EpisodeSource,aliases:ReportActors,requested=sourceLanguage):PacketEpisode{
  const {doc}=episode,layout=screenplayLayout(doc),roles=reportRoles(episode,aliases)
  const language=requested===sourceLanguage?originalLanguage(doc):requested
  const original=language===originalLanguage(doc),unavailable=!original&&!languageOptions(doc).some(l=>l.code===language)
  const byName=new Map(roles.map(r=>[normalizedName(r.name),r])),byKey=new Map(roles.map(r=>[r.id,r]))
  const lines:ReportRow[]=[]
  let speaker=''
  function read(entries:Entry[],initial:string){
    let current=initial
    const group=entries.map(entry=>{
      const source=entry.text.toString(),scene=layout.sceneFor.get(entry.id)||''
      if(entry.type==='Character')current=byName.get(normalizedName(nameRange(source,'Character').name))?.id||''
      else if(entry.type!=='Dialogue'&&entry.type!=='Parenthetical')current=''
      if(current&&scene)byKey.get(current)?.scenes.add(scene)
      const text=original?source:unavailable?'':languagePassage(doc,entry.id,language)
      const missing=!!source.trim()&&!text.trim()&&!original
      return {id:entry.id,type:entry.type,scene,text:missing?'[Translation missing]':text,speaker:current,number:entry.number,page:layout.pageFor.get(entry.id)||'',missing}
    })
    return {group,current}
  }
  for(const page of layout.pages)for(const row of page){
    if('entry' in row){const line=read([row.entry],speaker);speaker=line.current;lines.push({parts:[line.group]})}
    else{lines.push({parts:row.columns.map(entries=>read(entries,'').group)});speaker=''}
  }
  return {id:episode.id,name:episode.title,a4:layout.a4,language,roles,rows:lines,unavailable}
}
export function packetPart(episode:PacketEpisode,actors:Set<string>,mode:PacketMode):PacketPart|null{
  const selected=episode.roles.filter(r=>actors.has(r.actorId)),selectedRoles=new Set(selected.map(r=>r.id)),scenes=new Set(selected.flatMap(r=>[...r.scenes]))
  if(!selectedRoles.size)return null
  const rows:ReportRow[]=[],speakingScenes=new Set(episode.rows.flatMap(row=>row.parts.flat().filter(l=>l.type==='Dialogue'&&selectedRoles.has(l.speaker)).map(l=>l.scene)))
  for(const row of episode.rows){
    const parts=row.parts.map(group=>group.filter(line=>mode==='full'||(mode==='scenes'?scenes.has(line.scene):selectedRoles.has(line.speaker)||line.type==='Scene Heading'&&speakingScenes.has(line.scene)))).filter(group=>group.length)
    if(parts.length)rows.push({parts})
  }
  return rows.length?{episode:episode.name,a4:episode.a4,language:episode.language,rows,selectedRoles,missing:rows.reduce((n,r)=>n+r.parts.flat().filter(l=>l.missing).length,0)}:null
}

export const reportChoices={scene:'Scenes',location:'Locations',character:'Character dialogue',cast:'Cast',script:'Script',note:'Script notes',statistics:'Statistics',sceneTags:'Tags by scene',tags:'Tags by item',props:'Props',takes:'Shooting takes'} as const
export type ReportKind=keyof typeof reportChoices
const headings:Record<ReportKind,string[]>={
  scene:['Scene','Heading','INT/EXT','Location','Time','Pages','Length in eighths','Cast','Summary'],
  location:['Location','Heading appearances','Scenes','Props'],
  character:['Character','Actor','Scene','Heading','Page','Cue','Parenthetical','Dialogue','Words','Monologue over 100 words'],
  cast:['Character','Actor','Scenes','Scene count','Speaking scenes','Dialogue paragraphs','Dialogue words'],
  script:['Scene','Page','Element','Text'],note:['Scene','Page','Author','Date','Status','Note or reply','Thread'],
  statistics:['Measure','Count','Percent of paragraphs'],
  sceneTags:['Scene','Heading','Department','Item','Stage','Assigned to'],tags:['Department','Item','Scenes','Pages','Stage','Assigned to','Due date'],
  props:['Prop','Locations','Scenes','Stage','Assigned to','Due date','Description'],
  takes:['Scene','Heading','Shot','Take','Name','Language','Rating','Notes','Filename','Created']
}
export function reportTables(sources:EpisodeSource[],aliases:ReportActors,kinds:ReportKind[],language:string):ReportTable[]{
  const tables=new Map<ReportKind,ReportTable>(kinds.map(kind=>[kind,{name:reportChoices[kind],columns:['Episode',...headings[kind]],rows:[]}]))
  for(const episode of sources){
    const {doc}=episode,layout=screenplayLayout(doc),packet=packetEpisode(episode,aliases,language)
    if(packet.unavailable)throw new Error(episode.title+' has no '+language+' version.')
    const add=(kind:ReportKind,...row:ReportCell[])=>tables.get(kind)?.rows.push([episode.title,...row])
    const lines=packet.rows.flatMap(row=>row.parts.flat()),byId=new Map(lines.map(l=>[l.id,l]))
    const sceneById=new Map(layout.scenes.map(scene=>[scene.id,scene]))
    const heading=(id:string)=>byId.get(id)?.text||''
    const nums=(ids:Iterable<string>)=>{const set=new Set(ids);return layout.scenes.filter(s=>set.has(s.id)).map(s=>s.number).filter(Boolean).join(', ')}
    const roles=new Map(packet.roles.map(role=>[role.id,role])),inventory=visualInventory(doc)
    const used=new Set(activeDepartments(doc)),items=[...inventory.items.values()].filter(a=>used.has(a.category))
    const locations=propLocationIndex(doc)
    const count=new Map<string,number>(),speeches=new Map<string,ReportLine[]>(),missing=lines.filter(l=>l.missing).length
    let cue='',parenthetical='',active=''
    for(const line of lines){
      count.set(line.type,(count.get(line.type)||0)+1)
      const scene=sceneById.get(line.scene),role=roles.get(line.speaker)
      add('script',scene?.number||'',line.page,line.type,line.text)
      if(line.type==='Character'){cue=line.text;parenthetical='';active=line.speaker}
      else if(line.type==='Parenthetical'&&line.speaker===active)parenthetical=[parenthetical,line.text].filter(Boolean).join(' ')
      else if(line.type==='Dialogue'){
        if(role){const seq=speeches.get(role.id)||[];seq.push(line);speeches.set(role.id,seq)}
        const n=line.missing?0:words(line.text)
        add('character',presentationName(role?.name||''),role?.assigned?role.actor:'',scene?.number||'',heading(line.scene),line.page,cue,parenthetical,line.text,n,n>100?'Yes':'')
        parenthetical=''
      }else{cue='';parenthetical='';active=''}
    }
    for(const role of packet.roles){
      const speech=speeches.get(role.id)||[]
      add('cast',presentationName(role.name),role.assigned?role.actor:'',nums(role.scenes),role.scenes.size,new Set(speech.map(s=>s.scene).filter(Boolean)).size,speech.length,speech.reduce((n,s)=>n+(s.missing?0:words(s.text)),0))
    }
    for(const scene of layout.scenes){
      const info=parseSceneHeading(scene.heading),members=(inventory.byScene.get(scene.id)||[]).filter(a=>used.has(a.category))
      add('scene',scene.number,heading(scene.id),info.prefix,info.location,info.time,pageRange(scene),Math.ceil(scene.length*8),members.filter(a=>a.category==='Cast').map(a=>presentationName(a.name)).join(', '),sceneSynopsis(doc,scene).text)
      if(!members.length)add('sceneTags',scene.number,heading(scene.id),'','','','')
      for(const member of members)add('sceneTags',scene.number,heading(scene.id),departmentName(doc,member.category),member.name,productionStage(doc,member.key),cellValue(doc,member.key,'Assigned to'))
    }
    for(const asset of items){
      const tracked=[productionStage(doc,asset.key),cellValue(doc,asset.key,'Assigned to'),cellValue(doc,asset.key,'Due date')]
      const pages=Array.from(new Set(asset.uses.flatMap(use=>layout.pageFor.get(use.blockId)||[])))
      add('tags',departmentName(doc,asset.category),asset.name,nums(asset.scenes),pages.join(', '),...tracked)
      if(asset.category==='Props')add('props',asset.name,(locations.locationsByProp.get(asset.key)||[]).map(l=>l.name).join(', '),nums(asset.scenes),...tracked,cellValue(doc,asset.key,'Description'))
      if(asset.category==='Locations'){
        const appearances=layout.scenes.filter(s=>normalizedName(parseSceneHeading(s.heading).location)===normalizedName(asset.name)).length
        add('location',asset.name,appearances,nums(asset.scenes),(locations.propsByLocation.get(asset.key)||[]).map(p=>p.name).join(', '))
      }
    }
    add('statistics','Words',lines.reduce((n,l)=>n+(l.missing?0:words(l.text)),0),'')
    add('statistics','Paragraphs',lines.length,'');add('statistics','Scenes',layout.scenes.length,'');add('statistics','Script pages',layout.pages.length,'')
    if(missing)add('statistics','Untranslated paragraphs',missing,'')
    for(const [type,n] of count)add('statistics',type,n,Math.round(1000*n/lines.length)/10)
    if(tables.has('note'))for(const note of feedbackThreads(doc)){
      const id=note.source.selection?.blockId||'',line=byId.get(id),scene=sceneById.get(line?.scene||'')
      for(const message of [note,...note.replies])add('note',scene?.number||'',line?.page||'',message.author,message.createdAt,note.resolved?'Resolved':'Open',message.body,note.id)
    }
    if(tables.has('takes'))for(const take of doc.getMap<Y.Map<unknown>>('shootingTakes').values()){
      const field=(key:string)=>String(take.get(key)??''),scene=sceneById.get(field('sceneId'))
      add('takes',scene?.number||'',scene?heading(scene.id):'',field('shot')||field('number'),field('number'),field('name'),field('language'),field('rating'),field('note'),field('filename'),field('created'))
    }
  }
  return [...tables.values()]
}
