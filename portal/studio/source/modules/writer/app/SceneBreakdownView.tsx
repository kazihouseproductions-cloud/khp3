'use client'
import type * as Y from 'yjs'
import {SceneAssets} from './SceneAssets'
import './sceneInspector.css'

export function SceneBreakdownView({doc,sceneId,readOnly,jump,manage}:{
  doc:Y.Doc;sceneId:string;readOnly:boolean;manage?:(category:string)=>void;jump?:(id:string,start?:number,end?:number)=>void
}){
  return <section className="scene-department-breakdown" aria-label="Scene department breakdown">
    <SceneAssets key={sceneId} doc={doc} scene={sceneId} readOnly={readOnly} jump={jump} manage={manage}/>
  </section>
}
