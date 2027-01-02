'use client'
import {useDraftDismiss} from './useDraftDismiss'
import {FramedPhoto} from './PhotoPresentation'
import {useContext,useRef,useState,type CSSProperties} from 'react'
import type * as Y from 'yjs'
import {InspectorReturn} from './InspectorReturn'
import {ArrowUpRight,Clock3,ImagePlus,Moon,Sun,Sunrise,Sunset} from 'lucide-react'
import {SceneAssetLink,SceneAssets} from './SceneAssets'
import {ImageWindow} from './MoodBoard'
import {ImageThumb} from './ImageViewer'
import {SceneNameControl} from './SceneNameControl'
import {SceneColorControl} from './SceneColorControl'
import {SceneSummary} from './SceneSummary'
import {screenplayLayout} from './sceneLayout'
import {sceneSynopsis,writeSceneSynopsis} from './sceneSynopsis'
import {sceneColor} from './writing'
import {canonicalElementText,parseSceneHeading} from './catalog'
import {activeDepartments} from './departments'
import {ItemJobs} from './ItemJobs'
import {sceneKey,storeImage,imageOrigin} from './visualAssets'
import {projectReference} from './referenceImage'
import {imageAccept} from './VisualDetails'
import {frameChoices,sceneArt,sceneCover} from './sceneCover'
import {ScopeMessages} from './ItemDiscussion'
import {LinkedItemTasks,useLinkedTaskCount} from './MessageTasks'
import {WriterContext} from './RevisionSwitch'
import './sceneInspector.css'

function TimeOfDay({time}:{time:string}){
  const Icon=/DAWN|SUNRISE|MORNING|ভোর|সকাল/.test(time)?Sunrise:
    /DUSK|SUNSET|TWILIGHT|EVENING|সন্ধ্যা/.test(time)?Sunset:
    /NIGHT|রাত/.test(time)?Moon:
    /DAY|NOON|GOLDEN HOUR|দিন|দুপুর|বিকেল/.test(time)?Sun:Clock3
  return <Icon className="scene-daylight-icon" aria-label={time.toLocaleLowerCase()} size={14}/>
}

type Props={openSheet:()=>void;back?:()=>void;close?:()=>void;doc:Y.Doc;scene:string;heading:string;number:string;author:string;readOnly:boolean;jump:(id:string,start?:number,end?:number)=>void;manage:(name:string)=>void}
export function SceneInspector({doc,scene,heading,number,author,readOnly,back,close,openSheet,...actions}:Props){
  const [job60,setJob60]=useState(null)
  const writer=useContext(WriterContext)
  const formatted=canonicalElementText('Scene Heading',heading)
  const {prefix,location,start,end,time,season}=parseSceneHeading(formatted)
  const screenplay=screenplayLayout(doc),span=screenplay.scenes.find(s=>s.id===scene)
  const taskCount=useLinkedTaskCount(doc,sceneKey(scene))
  const shownNumber=number||(span?screenplay.scenes.indexOf(span)+1:'')
  const when=[time,season].filter(Boolean).join(' · '),tint=sceneColor(doc,scene)
  const description=span?sceneSynopsis(doc,span).text:''
  const choices=frameChoices(doc),cover=sceneCover(doc,scene),options=sceneArt(doc,scene)
  const [status,setStatus]=useState(''),[choosing,setChoosing]=useState(false)
  const coverRef=useDraftDismiss<HTMLElement>(choosing,()=>setChoosing(false))
  const trigger=useRef<HTMLButtonElement>(null)
  function finish(){setChoosing(false);requestAnimationFrame(()=>trigger.current?.focus())}
  function choose(value:string){
    if(readOnly)return
    doc.transact(()=>choices.set(scene,value),imageOrigin)
    setStatus('');finish()
  }
  async function upload(file?:File){
    if(!file||readOnly)return
    setStatus('Adding cover…')
    try{
      const src=await projectReference(file)
      doc.transact(()=>{const ref=storeImage(doc,sceneKey(scene),src,file.name.replace(/\.[^.]+$/,'')||'Scene cover','Concept');choices.set(scene,ref)},imageOrigin)
      setStatus('');finish()
    }catch{setStatus('Could not read this image. Choose a JPEG, PNG or WebP file.')}
  }
  const display=choices.get(scene)||'auto'
  return <div className="inspector-inner scene-inspector" aria-label="Scene inspector">
    <header className="scene-inspector-heading">
      <div className="scene-heading-band" style={tint?{'--scene-tint':tint} as CSSProperties:undefined} data-colored={!!tint||undefined}>
        <div className="scene-heading-identity">
          <strong className="scene-heading-number" aria-label={'Scene '+shownNumber}>{shownNumber}</strong>
          <SceneNameControl key={scene} doc={doc} id={scene} heading={[prefix,location].filter(Boolean).join(' ')||'UNTITLED SCENE'} readOnly={readOnly}/>
        </div>
        {when&&<div className="scene-setting-line">{time&&<TimeOfDay time={time}/>}<span>{when}</span></div>}
        <div className="scene-heading-actions">
          <SceneColorControl key={scene} doc={doc} id={scene} readOnly={readOnly}/>
          <button type="button" className="scene-open-sheet" aria-label={'Open scene '+shownNumber+' in department sheets'} title="Open in Scene breakdown" onClick={openSheet}><ArrowUpRight size={16}/></button>
          {close&&<InspectorReturn back={back} close={close} closeLabel="Close scene info"/>}
        </div>
      </div>
      {span&&(readOnly?description&&<p className="scene-intro-copy">{description}</p>:
        <textarea rows={1} className="scene-intro-copy" aria-label="Scene description" placeholder="Scene description" value={description} onChange={e=>writeSceneSynopsis(doc,scene,e.target.value)}/>)}
    </header>
    {(cover||!readOnly)&&<section ref={coverRef} className="scene-cover" aria-label="Scene cover">
      {cover&&<ImageThumb image={cover} label={'View cover for '+(location||'scene')}/>}
      {!readOnly&&<button type="button" ref={trigger} className="scene-cover-toggle" title={cover?'Change cover':'Add cover'} aria-label={cover?'Change cover':'Add cover'} aria-expanded={choosing} onClick={()=>{setChoosing(!choosing);setStatus('')}}>
        <ImagePlus size={15} aria-hidden/></button>}
      {cover&&!readOnly&&<button className="scene-remove-cover" type="button" onClick={()=>choose('none')}>Remove cover</button>}
      {!readOnly&&choosing&&<div className="scene-cover-picker" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();finish()}}}>
        <label className="cover-upload">Upload image<input autoFocus type="file" aria-label="Upload scene cover" accept={imageAccept} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void upload(file)}}/></label>
        {options.length>0&&<div className="cover-choices" role="group" aria-label="Choose cover artwork">{options.map(r=><button key={r.id} aria-label={'Use '+r.name+' as cover'} title={r.name} aria-pressed={display===r.id} onClick={()=>choose(r.id)}><FramedPhoto doc={doc} image={r} alt="" loading="lazy"/></button>)}</div>}
        <div className="cover-sources" aria-label="Cover source">
          <button type="button" aria-pressed={display==='auto'} onClick={()=>choose('auto')}>Automatic</button>
          <button type="button" aria-pressed={display==='location'} onClick={()=>choose('location')}>Use location image</button>
          <button type="button" aria-pressed={display==='none'} onClick={()=>choose('none')}>Hide cover</button>
        </div>
        {status&&<span role="status">{status}</span>}
      </div>}
    </section>}
    <SceneAssets key={scene} doc={doc} scene={scene} readOnly={readOnly} {...actions} extraLists={[
      {id:'concept',title:'Artwork',count:options.length,content:<ImageWindow key={scene} doc={doc} scene={scene} author={author} readOnly={readOnly} cover={cover} onCover={choose}/>},
      ...[{id:'tasks',title:'Tasks',controls60:expand=>!readOnly&&(!process.env.KHP_AUTH||parent.qStudio.sceneAccess)&&<span className="jobs60">{['Make task','Connect','↗'].map((v,i)=><button key={v} title={i===2?'Open task planner':v} onClick={()=>{if(i===2)return parent.qStudio.addRelated('scene/'+scene,formatted);expand();setJob60({mode:i?'link':'make',scene})}}>{v}</button>)}</span>,count:taskCount||undefined,content:<><ItemJobs request={job60?.scene===scene?job60:null} department="Scenes" departments={activeDepartments(doc)} itemKey={'scene/'+scene} name={formatted} readOnly={readOnly}/>{taskCount>0&&<LinkedItemTasks doc={doc} itemKey={sceneKey(scene)} readOnly={readOnly}/>}</>}],
      {id:'discussion',title:'Discussion',content:<ScopeMessages doc={doc} scope={{kind:'scene',sceneId:scene}} me={writer} readOnly={readOnly} label="Comment on this scene"/>},

    ]}/>
  </div>
}
