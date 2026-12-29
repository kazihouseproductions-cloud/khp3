'use client'
import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {LibraryBig} from 'lucide-react'
import {activeSeries,actorCredit,parseSeriesLibrary,readSeriesStorage,seriesChanged,seriesStorageKey,type Series,type ReportEpisode} from './seriesData'
import {readSeries,type SeriesContext} from './seriesScripts'
import {SeriesSetup} from './SeriesSetup'
import {visualInventory} from './visualAssets'
import './seriesEpisodes.css'

export type {ReportEpisode} from './seriesData'
type Snapshot={token:object;episodes:ReportEpisode[];issues:string[]}
function actorResolvers(series:Series|undefined,episodes:ReportEpisode[]){
  const byId=new Map(episodes.map(e=>[e.id,e]))
  function credit(episodeId:string,actorKey:string,localName?:string){
    const ep=byId.get(episodeId)
    return actorCredit(series,ep,actorKey,localName??((ep&&visualInventory(ep.doc).items.get(actorKey)?.name)||''))
  }
  return {
    actorName:(episodeId:string,actorKey:string,localName:string)=>credit(episodeId,actorKey,localName).name,
    actorIdentity:(episodeId:string,actorKey:string,localName?:string)=>credit(episodeId,actorKey,localName).id
  }
}
export function useSeriesEpisodes({doc,projectId,title,me,readOnly}:SeriesContext){
  const id=projectId||'sample',email=me?.email,name=me?.name,storageKey=seriesStorageKey(me)
  const subscribe=useCallback((changed:()=>void)=>{
    const stored=(e:StorageEvent)=>{if(!e.key||e.key===storageKey)changed()}
    const local=(e:Event)=>{if((e as CustomEvent).detail===storageKey)changed()}
    window.addEventListener('storage',stored);window.addEventListener(seriesChanged,local)
    return ()=>{window.removeEventListener('storage',stored);window.removeEventListener(seriesChanged,local)}
  },[storageKey])
  const raw=useSyncExternalStore(subscribe,()=>readSeriesStorage(storageKey),()=> '')
  const library=useMemo(()=>parseSeriesLibrary(raw),[raw]),series=activeSeries(library,id)
  const context=useMemo(()=>({doc,projectId:id,title,me:email?{email,name:name||email}:null,readOnly}),[doc,id,title,email,name,readOnly])
  const idsKey=JSON.stringify(series?.episodes||[id])
  const ids=useMemo(()=>JSON.parse(idsKey) as string[],[idsKey])
  const [serial,reload]=useState(0),[opening,edit]=useState(false),[busy,setBusy]=useState(false)
  const token=useMemo(()=>({}),[context,ids,serial])
  const [snapshot,show]=useState<Snapshot|null>(null)
  const refresh=useCallback(()=>reload(n=>n+1),[])
  const current=useMemo(()=>({id,title:title||'Untitled screenplay',doc,number:Math.max(1,ids.indexOf(id)+1),readOnly}),[id,title,doc,ids,readOnly])
  const currentList=useMemo(()=>[current],[current])
  useEffect(()=>{
    if(ids.length===1&&ids[0]===id){setBusy(false);return}
    let alive=true,running=false,again=false
    let cache=new Map<string,ReportEpisode>()
    async function load(){
      if(!alive)return
      if(running){again=true;return}
      running=true;setBusy(true)
      const prev=cache
      const result=await readSeries(context,ids,false,prev)
      if(!alive){result.release();return}
      const next=new Map(result.episodes.map(e=>[e.id,e]))
      for(const ep of prev.values())if(ep.doc!==doc&&ep.doc!==next.get(ep.id)?.doc)ep.doc.destroy()
      cache=next
      show({token,episodes:result.episodes,issues:result.issues});setBusy(false)
      running=false
      if(again){again=false;void load()}
    }
    void load()
    const check=()=>{if(!document.hidden)void load()}
    const timer=window.setInterval(check,20000)
    window.addEventListener('focus',check);document.addEventListener('visibilitychange',check)
    return ()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check)
      for(const ep of cache.values())if(ep.doc!==doc)ep.doc.destroy()}
  },[context,id,ids,doc,serial,token])
  const multi=ids.length>1,ready=multi&&snapshot?.token===token
  const episodes=ready?snapshot.episodes:currentList
  const issues=ready?snapshot.issues:[]
  const needsLoad=multi&&!ready
  const closed=useRef(false),latest=useRef(token),currentSeries=useRef(series)
  latest.current=token;currentSeries.current=series
  useEffect(()=>{closed.current=false;return ()=>{closed.current=true}},[])
  const readFresh=useCallback(async()=>{
    const fresh=await readSeries(context,ids,true)
    if(latest.current!==token||closed.current){fresh.release();throw Error('The selected series changed. Run the report again.')}
    return {...fresh,...actorResolvers(currentSeries.current,fresh.episodes)}
  },[context,ids,token])
  const {actorName,actorIdentity}=useMemo(()=>actorResolvers(series,episodes),[series,episodes])
  const controls=<><button type="button" className="series-open" aria-label="Manage series and episodes" onClick={()=>edit(true)}><LibraryBig size={15}/>{series?.name||'Series'}</button>
    {opening&&<SeriesSetup key={storageKey+id} context={context} storageKey={storageKey} library={library} series={series} episodes={episodes} issues={issues} refresh={refresh} close={()=>edit(false)}/>}</>
  return {episodes,loading:needsLoad||multi&&busy,issues,seriesName:series?.name||'',controls,refresh,actorName,actorIdentity,readFresh}
}
