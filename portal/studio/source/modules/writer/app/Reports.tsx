'use client'
import {useEffect,useReducer,useState} from 'react'
import type * as Y from 'yjs'
import {Download,Printer} from 'lucide-react'
import {ProductionReportTools} from './ToolsPanel'
import {useSeriesEpisodes} from './SeriesEpisodes'
import {languageOptions} from './languageVersions'
import {exportName} from './FileExport'
import {packetEpisode,packetPart,packetModes,reportChoices,reportRoles,reportTables,sourceLanguage,type EpisodeSource,type PacketMode,type ReportActors,type ReportKind} from './reportData'
import {buildReportWorkbook,downloadReport} from './reportWorkbook'
import {packagePDFs,printMaterial,type Material} from './actorPacketOutput'
import './reports.css'

type Grouping='together'|'actor'|'episode'|'individual'
type Credit={id:string;name:string;assigned:boolean;roles:Set<string>;episodes:Set<string>}
function credits(episodes:EpisodeSource[],aliases:ReportActors){
  const result=new Map<string,Credit>()
  for(const ep of episodes)for(const role of reportRoles(ep,aliases)){
    let credit=result.get(role.actorId)
    if(!credit){credit={id:role.actorId,name:role.actor,assigned:role.assigned,roles:new Set(),episodes:new Set()};result.set(role.actorId,credit)}
    credit.roles.add(role.name);credit.episodes.add(ep.title)
  }
  return [...result.values()].sort((a,b)=>Number(b.assigned)-Number(a.assigned)||a.name.localeCompare(b.name))
}
export function createActorMaterials(episodes:EpisodeSource[],aliases:ReportActors,ids:Set<string>,scope:PacketMode,language:string,group:Grouping,title:string):Material[]{
  const cast=credits(episodes,aliases).filter(c=>ids.has(c.id)),models=episodes.map(e=>packetEpisode(e,aliases,language))
  const groups=group==='actor'||group==='individual'?cast.map(c=>[c]):[cast]
  const batches=group==='episode'||group==='individual'?models.map(e=>[e]):[models]
  const result:Material[]=[]
  for(const actors of groups)for(const batch of batches){
    const picked=new Set(actors.map(c=>c.id)),parts=batch.flatMap(ep=>{
      const part=packetPart(ep,picked,scope)
      if(part&&ep.unavailable)throw Error(ep.name+' has no '+language+' version.')
      return part?[part]:[]
    })
    if(!parts.length)continue
    const names=actors.map(c=>c.name).join(', '),label=actors.length>3?actors.length+' performers':names
    const name=[label,batch.length===1?batch[0].name:title,packetModes[scope]].filter(Boolean).join(' - ')
    result.push({name,parts})
  }
  return result
}
function changeSet<T>(current:Set<T>,item:T,on:boolean){const next=new Set(current);if(on)next.add(item);else next.delete(item);return next}
type Props={doc:Y.Doc;projectId:string;title:string;readOnly:boolean;me:{name:string;email:string}|null}
export function Reports(props:Props){
  const series=useSeriesEpisodes(props),{episodes,issues}=series
  const [,redraw]=useReducer(n=>n+1,0)
  useEffect(()=>{for(const e of episodes)e.doc.on('update',redraw);return()=>{for(const e of episodes)e.doc.off('update',redraw)}},[episodes])
  const [section,setSection]=useState<'actors'|'reports'>('actors'),[disabledEpisodes,disableEpisodes]=useState<Set<string>>(()=>new Set())
  const [actors,chooseActors]=useState<Set<string>|null>(null),[mode,setMode]=useState<PacketMode>('scenes'),[group,setGroup]=useState<Grouping>('actor')
  const [kinds,chooseKind]=useState<Set<ReportKind>>(()=>new Set(['scene','cast','props'])),[language,setLanguage]=useState(sourceLanguage)
  const [busy,working]=useState(false),[notice,tell]=useState(''),[error,problem]=useState(''),[acceptPartial,allowPartial]=useState(false)
  const sources=episodes.filter(e=>!disabledEpisodes.has(e.id)),roster=credits(sources,series),scope=series.seriesName||props.title
  const choices=new Map<string,string>()
  for(const e of sources)for(const l of languageOptions(e.doc))choices.set(l.code,l.name)
  const chosen=actors||new Set(roster.length?[roster[0].id]:[])
  const selected=roster.filter(c=>chosen.has(c.id)),selectedIds=new Set(selected.map(c=>c.id))
  const unavailable=language!==sourceLanguage&&sources.some(e=>!languageOptions(e.doc).some(l=>l.code===language))
  const frozen=busy||series.loading||!sources.length||(issues.length>0&&!acceptPartial)||unavailable
  const preview=section==='actors'&&selected.length&&sources.length?packetPart(packetEpisode(sources.find(e=>reportRoles(e,series).some(role=>selectedIds.has(role.actorId)))||sources[0],series,language),selectedIds,mode):null
  const tablePreview=section==='reports'&&sources.length&&kinds.size&&!unavailable?reportTables(sources.slice(0,1),series,[[...kinds][0]],language)[0]:undefined
  async function output(format:'pdf'|'xlsx'|'print'){
    if(frozen||section==='actors'&&!selected.length||section==='reports'&&!kinds.size)return
    let win:Window|null=null
    if(format==='print'){
      win=window.open('','_blank')
      if(!win){problem('Allow a print window, or choose Download PDF.');return}
      win.opener=null;win.document.title='Cutroom print';win.document.body.textContent='Preparing pages…'
    }
    working(true);tell('Preparing reports…');problem('')
    try{
      const fresh=await series.readFresh()
      let material:Material[]=[]
      try{
        if(fresh.issues.length&&!acceptPartial)throw Error(fresh.issues.join(' '))
        const freshSources=fresh.episodes.filter(e=>!disabledEpisodes.has(e.id))
        if(!freshSources.length)throw Error('No selected episodes are available.')
        if(section==='actors')material=createActorMaterials(freshSources,fresh,selectedIds,mode,language,group,scope)
        else{
          const tables=reportTables(freshSources,fresh,[...kinds],language)
          if(format==='xlsx'){
            downloadReport(exportName(scope+' - Reports','xlsx'),buildReportWorkbook(tables),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
            tell('Excel workbook downloaded.');return
          }
          material=[{name:scope+' - Reports',parts:[],tables}]
        }
      }finally{fresh.release()}
      if(!material.length)throw Error('There are no matching pages for the selected actors and episodes.')
      const missing=material.reduce((n,m)=>n+m.parts.reduce((m,p)=>m+p.missing,0),0)
      if(win){await printMaterial(win,material);tell('Print view opened.'+(missing?' Missing translations are marked in the text.':''))}
      else{const file=await packagePDFs(material,n=>tell('Preparing PDF '+n+' of '+material.length+'…'));downloadReport(file.name,file.bytes,file.mime);tell((material.length===1?'PDF downloaded.':material.length+' PDFs downloaded in a ZIP file.')+(missing?' Missing translations are marked in the text.':''))}
    }catch(e){win?.close();tell('');problem(e instanceof Error?e.message:'Report generation failed.')}
    finally{working(false)}
  }
  return <section className="reports-workspace" aria-label="Reports">
    <header><h2>Reports</h2>{series.controls}</header><ProductionReportTools doc={props.doc} readOnly={props.readOnly}/>
    <nav aria-label="Report format"><button aria-pressed={section==='actors'} onClick={()=>setSection('actors')}>Actor packets</button><button aria-pressed={section==='reports'} onClick={()=>setSection('reports')}>Production reports</button></nav>
    <div className="report-scope"><details><summary>Episodes <small>{sources.length} / {episodes.length}</small></summary><div>{episodes.map(ep=><label key={ep.id}><input type="checkbox" checked={!disabledEpisodes.has(ep.id)} onChange={e=>disableEpisodes(changeSet(disabledEpisodes,ep.id,!e.target.checked))}/>{ep.number}. {ep.title}</label>)}</div></details>
      <label>Language <select value={language} onChange={e=>setLanguage(e.target.value)}><option value={sourceLanguage}>Original per episode</option>{[...choices].map(([code,name])=><option value={code} key={code}>{name}</option>)}</select></label></div>
    {!!issues.length&&<aside className="report-warning" role="status">{issues.join(' ')} <label><input type="checkbox" checked={acceptPartial} onChange={e=>allowPartial(e.target.checked)}/>Use available episodes</label></aside>}
    {unavailable&&<p className="report-warning">This language version is missing from one or more selected episodes.</p>}
    <div className="reports-content"><div className="report-setup">
    {section==='actors'?<><h3>Actors and roles</h3>
      {roster.length>0&&<div className="report-select"><button onClick={()=>chooseActors(new Set(roster.map(c=>c.id)))}>Select all</button><button onClick={()=>chooseActors(new Set())}>Clear</button></div>}
      <div className="report-actors">{roster.map(c=><label key={c.id}><input type="checkbox" checked={chosen.has(c.id)} onChange={e=>chooseActors(changeSet(chosen,c.id,e.target.checked))}/><span>{c.name}<small>{c.assigned?[...c.roles].join(', '):'Unassigned role'}</small></span></label>)}</div>
      {!roster.length&&<p>Add character cues to the script or cast members to a scene to prepare actor packets.</p>}
      <label>Include<select value={mode} onChange={e=>setMode(e.target.value as PacketMode)}>{Object.entries(packetModes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>Files<select value={group} onChange={e=>setGroup(e.target.value as Grouping)}><option value="actor">One PDF per actor</option><option value="together">One combined PDF</option><option value="episode">One PDF per episode</option><option value="individual">One PDF per actor per episode</option></select></label>
    </>:<><h3>Report sheets</h3><div className="report-select"><button onClick={()=>chooseKind(new Set(Object.keys(reportChoices) as ReportKind[]))}>Select all</button><button onClick={()=>chooseKind(new Set())}>Clear</button></div>
      <div className="report-kinds">{(Object.keys(reportChoices) as ReportKind[]).map(k=><label key={k}><input type="checkbox" checked={kinds.has(k)} onChange={e=>chooseKind(changeSet(kinds,k,e.target.checked))}/>{reportChoices[k]}</label>)}</div></>}
    </div><div className="report-result"><h3>Preview</h3>
      {section==='actors'?preview?<article className="report-paper" lang={preview.language}><b>{preview.episode}</b>{preview.rows.slice(0,12).map((row,i)=><div key={i} className={row.parts.length===2?'report-dual':''}>{row.parts.map((part,k)=><div key={k}>{part.map(line=><p data-type={line.type} key={line.id}><span data-marked={preview.selectedRoles.has(line.speaker)||undefined}>{line.type==='Scene Heading'&&line.number?line.number+'  ':''}{line.text}</span></p>)}</div>)}</div>)}</article>:<p>Select a performer with matching pages to preview the packet.</p>:
      tablePreview?<div className="report-table-preview"><strong>{tablePreview.name} · {sources[0].title}</strong><table><thead><tr>{tablePreview.columns.slice(1).map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{tablePreview.rows.slice(0,8).map((r,i)=><tr key={i}>{r.slice(1).map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>:<p>Select a report for a preview.</p>}
    </div></div>
    <footer><div>{section==='reports'&&<button disabled={frozen||!kinds.size} onClick={()=>void output('xlsx')}><Download size={15}/>Excel workbook</button>}<button disabled={frozen||(section==='actors'?!selected.length:!kinds.size)} onClick={()=>void output('pdf')}><Download size={15}/>Download PDF</button><button disabled={frozen||(section==='actors'?!selected.length:!kinds.size)} onClick={()=>void output('print')}><Printer size={15}/>Print</button></div>
      <span role="status">{series.loading?'Loading episodes…':notice}</span>{error&&<span role="alert">{error}</span>}</footer>
  </section>
}
