import {useEffect,useState,useRef} from 'react'
import './storyView36.css'

export function StoryView36({scene='',shot='',mode='Storyboard',full=false}){
 const el=useRef<HTMLDivElement>(null)
 const [local,setLocal]=useState(!!scene&&!full)
 useEffect(()=>setLocal(!!scene&&!full),[scene,full])
 useEffect(()=>{
  let clean
  function refresh(){
   clean?.()
   const q=parent.qStudio
   const first=q.story().shots.find(s=>s.sceneId===scene)
   clean=q.renderStory(el.current,{scene:local?scene:'',shot:shot||first?.id,mode})
  }
  refresh()
  parent.addEventListener('storychange',refresh)
  return ()=>{clean?.();parent.removeEventListener('storychange',refresh)}
 },[scene,shot,mode,local])
 return <section className={'storyView36 '+(full?'full':'')}>{scene&&<button type="button" onClick={()=>setLocal(!local)}>{local?'Show all scenes':'Only this scene'}</button>}<div ref={el}/></section>
}
