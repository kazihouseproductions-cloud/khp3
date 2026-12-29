import type * as Y from 'yjs'
import {normalizedName} from './catalog'
import {messageAssetId} from './messageReferenceData'

export type Series={id:string;name:string;episodes:string[];actors:Record<string,string>;credits:Record<string,string>}
export type SeriesLibrary={series:Series[];choices:Record<string,string>}
export type EpisodePerson={email:string;name:string}|null
export type ReportEpisode={id:string;title:string;doc:Y.Doc;readOnly:boolean;number:number}
type Edit=(library:SeriesLibrary)=>void
export const seriesStorageKey=(me:EpisodePerson)=>'cutroom.series.v1.'+(me?.email?.trim().toLowerCase()||'device')
export const seriesChanged='cutroom:series-changed'
const obj=(value:unknown)=>!!value&&typeof value==='object'&&!Array.isArray(value)
const strings=(value:unknown):Record<string,string>=>Object.fromEntries(obj(value)?Object.entries(value!).filter(([k,v])=>k!=='__proto__'&&k!=='constructor'&&typeof v==='string'):[])
export function parseSeriesLibrary(raw:string):SeriesLibrary{
  const empty:SeriesLibrary={series:[],choices:{}}
  if(!raw)return empty
  let value;try{value=JSON.parse(raw)}catch{return empty}
  if(!value||!Array.isArray(value.series))return empty
  return {series:value.series.flatMap((s:Series)=>{
    if(!s||typeof s.id!=='string'||!s.id||typeof s.name!=='string'||!Array.isArray(s.episodes))return []
    const episodes=Array.from(new Set(s.episodes.filter(id=>typeof id==='string'&&id)))
    return [{id:s.id,name:s.name,episodes,actors:strings(s.actors),credits:strings(s.credits)}]
  }),choices:strings(value.choices)}
}
export function readSeriesStorage(key:string){
  try{return localStorage.getItem(key)||''}catch{return ''}
}
export async function changeSeriesStorage(key:string,edit:Edit){
  function commit(){
    let data:SeriesLibrary
    try{data=parseSeriesLibrary(localStorage.getItem(key)||'')}catch{throw Error('Browser storage is unavailable.')}
    edit(data)
    try{localStorage.setItem(key,JSON.stringify(data))}catch{throw Error('The browser could not save these series settings.')}
    window.dispatchEvent(new CustomEvent(seriesChanged,{detail:key}))
  }
  if(typeof navigator!=='undefined'&&navigator.locks?.request)await navigator.locks.request(key,commit)
  else commit()
}
export function activeSeries(library:SeriesLibrary,id:string){
  const choices=library.series.filter(s=>s.episodes.includes(id))
  const choice=library.choices[id]
  return choice===''?undefined:choices.find(s=>s.id===choice)||choices[0]
}
export const creditKey=(episode:ReportEpisode,actorKey:string)=>JSON.stringify([episode.id,messageAssetId(episode.doc,actorKey)])
export const defaultActorId=(name:string)=>'name:'+normalizedName(name)
export function actorCredit(series:Series|undefined,episode:ReportEpisode|undefined,key:string,name:string){
  const linked=series&&episode&&series.credits[creditKey(episode,key)]
  const id=linked||defaultActorId(name)
  return {id,name:series?.actors[id]||name}
}
