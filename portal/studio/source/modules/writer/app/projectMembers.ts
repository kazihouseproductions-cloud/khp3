'use client'
import {useCallback,useEffect,useState} from 'react'
import type * as Y from 'yjs'
import {threadProjectId} from './threadActors'
import type {Writer} from './revisions'
import {api} from './sync'

type Directory={people:{id:string;name:string;email:string}[]}
const inflight=new WeakMap<Y.Doc,Map<string,Promise<Writer[]>>>()

export function loadProjectMembers(doc:Y.Doc,me:Writer):Promise<Writer[]>{
  const project=threadProjectId(doc),email=me.id.trim().toLowerCase()
  if(!project||project==='sample'||project.startsWith('device-')||!email.includes('@'))return Promise.resolve([me])
  let requests=inflight.get(doc)
  if(!requests){requests=new Map();inflight.set(doc,requests)}
  const key=JSON.stringify([project,email])
  const pending=requests.get(key)
  if(pending)return pending
  const request=api<Directory>('privateDirectory',{id:project,expectedEmail:email}).then(data=>{
    const people=new Map<string,Writer>([[email,{id:email,name:me.name}]])
    for(const person of data.people){
      const id=person.email.trim().toLowerCase()
      if(id&&!people.has(id))people.set(id,{id,name:person.name.trim()||id})
    }
    return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id))
  }).finally(()=>requests!.delete(key))
  requests.set(key,request)
  return request
}

export function useProjectMembers(doc:Y.Doc,me:Writer){
  const [retry,setRetry]=useState(0),project=threadProjectId(doc)
  const {id,name}=me
  const [loaded,setLoaded]=useState<{doc:Y.Doc;project:string;id:string;name:string;people:Writer[];retry:number;error:string}|null>(null)
  useEffect(()=>{
    let current=true
    const writer={id,name}
    void loadProjectMembers(doc,writer).then(people=>{
      if(current)setLoaded({doc,project,id,name,people,retry,error:''})
    },failure=>{
      if(current)setLoaded({doc,project,id,name,people:[writer],retry,error:failure instanceof Error?failure.message:'Could not load project members.'})
    })
    return ()=>{current=false}
  },[doc,project,id,name,retry])
  const state=loaded?.doc===doc&&loaded.project===project&&loaded.id===id&&loaded.name===name?loaded:null
  const refresh=useCallback(()=>setRetry(v=>v+1),[])
  return {people:state?.people||[me],loading:state?.retry!==retry,error:state?.error||'',refresh}
}
