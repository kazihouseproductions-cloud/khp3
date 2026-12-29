'use client'
import {useEffect,useState} from 'react'
import type * as Y from 'yjs'
import {screenplayLayout} from './sceneLayout'
import {sceneKey,imagesFor} from './visualAssets'
import {assetStage,setAssetStage,sheetChoices} from './sheetData'
import {SheetChoice} from './SheetChoice'

export function SceneStage({doc,scene,readOnly}:{doc:Y.Doc;scene:string;readOnly:boolean}){
  const key=sceneKey(scene),stage=assetStage(doc,key)
  return <div className="script-scene-stage"><SheetChoice doc={doc} field="Stage" title="Scene stage" label="Scene stage" value={stage} inherited={imagesFor(doc,key)[0]?.stage||''} placeholder="Stage" options={sheetChoices(doc,'Stage')} readOnly={readOnly} change={v=>setAssetStage(doc,key,v)}/></div>
}

export function ScreenplayStats({doc,words,scenes,active,script}:{doc:Y.Doc|null;words:number;scenes:number;active:string;script:boolean}){
  const layout=doc?screenplayLayout(doc):null
  const [visible,setVisible]=useState('')
  useEffect(()=>{
    setVisible('')
    if(!script||!doc)return
    const canvas=document.querySelector<HTMLElement>('.primary-pane .canvas')
    if(!canvas)return
    let frame=0
    function measure(){
      const sheets=canvas!.querySelectorAll<HTMLElement>('.sp-paper-host .sp-sheet[data-page]')
      const boundary=canvas!.getBoundingClientRect()
      const readLine=boundary.top+Math.min(100,canvas!.clientHeight*.25)
      let page=''
      for(const sheet of sheets){page=sheet.dataset.page||'';if(sheet.getBoundingClientRect().bottom>=readLine)break}
      setVisible(page)
    }
    const changed=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)}
    const watch=new ResizeObserver(changed)
    watch.observe(canvas)
    const paper=canvas.querySelector('.sp-paper-host')
    if(paper)watch.observe(paper)
    canvas.addEventListener('scroll',changed,{passive:true});changed()
    return()=>{watch.disconnect();canvas.removeEventListener('scroll',changed);cancelAnimationFrame(frame)}
  },[doc,script,layout?.pages.length])
  const page=(script&&visible)||layout?.pageFor.get(active)||layout?.labels[0]||'1'
  return <span className="foot-stats" aria-label="Screenplay statistics">
    <span>{words.toLocaleString()} {words===1?'word':'words'}</span>
    <span>{scenes.toLocaleString()} {scenes===1?'scene':'scenes'}</span>
    <span title={layout?.pages.length+' screenplay pages'}>Page {page} of {layout?.labels.at(-1)||'1'}</span>
  </span>
}
