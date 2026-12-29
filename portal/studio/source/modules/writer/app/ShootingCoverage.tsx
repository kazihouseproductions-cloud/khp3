'use client'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import * as Y from 'yjs'
import {Mic,Square,Headphones,PencilLine,Hand,Undo2,NotebookText} from 'lucide-react'
import {screenplayLayout} from './sceneLayout'
import {languageOptions,originalLanguage,languagePassage} from './languageVersions'
import {takesOf,marksOf,recordMarks,location,suggestCoverage,ratings,type Mark,type Passage} from './coverageData'
import {CoverageManuscript} from './CoverageManuscript'
import {shotTypes,takeShotCode} from './shotTypes'
import {writeField} from './treatments'
import {TakeFeedback} from './TakeFeedback'
import {X} from 'lucide-react'
import {coverageLedger,coveragePercent,takeCoveredWords,takeName,shotLabel,recordStroke} from './coverageLedger'
import {ShootingTakesLog} from './ShootingTakesLog'
import './shootingCoverage.css'
import './coverage36.css'
import {PlanningScript,PlanMenu} from './PlanningScript'
import {TakePhoto} from './TakePhoto'

type Recognizer = {
  lang:string; continuous:boolean; interimResults:boolean; start:()=>void; stop:()=>void; abort:()=>void;
  onresult:((e:{resultIndex:number;results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void)|null;
  onerror:((e:{error:string})=>void)|null; onend:(()=>void)|null
}
function speechEngine(){
  const b=window as unknown as {SpeechRecognition?:new()=>Recognizer;webkitSpeechRecognition?:new()=>Recognizer}
  return b.SpeechRecognition||b.webkitSpeechRecognition
}
export function ShootingCoverage({doc,author,initialScene,initialLanguage,readOnly,takeHost,openTakes,finish}:{doc:Y.Doc;author:string;takeHost?:HTMLElement|null;openTakes?:()=>void;finish?:()=>void;initialScene?:string;initialLanguage?:string;readOnly:boolean}){
  const [mode,setMode]=useState('plan'),[scriptId,setScript]=useState('main')
  const scripts=doc.getMap<string>('coverageScripts')
  const [,refresh]=useState(0),[chosen,choose]=useState(initialScene||''),[language,setLanguage]=useState(initialLanguage||originalLanguage(doc))
  const [selected,select]=useState(''),[sceneOnly,limit]=useState(false),[panel,show]=useState<'script'|'details'|'log'>('script')
  const [pan,setPan]=useState(false),[shotChoice,chooseShot]=useState<{scene:string;lang:string;number:number;take?:number}|null>(null),[focus,setFocus]=useState({id:initialScene||'',tick:0}),[transcript,setTranscript]=useState('')
  const [proposals,review]=useState<ReturnType<typeof suggestCoverage>>([]),[checked,check]=useState<number[]>([])
  const [inline,setInline]=useState<{id:string;x:number;y:number}|null>(null),[margin,setMargin]=useState(false)
  const detailsRef=useRef<HTMLElement>(null),[editRequest,requestEdit]=useState(0)
  const inlineRef=useRef<HTMLDivElement>(null),workspace=useRef<HTMLElement>(null)
  const [adjust,setAdjust]=useState('')
  const [remove,confirmRemove]=useState(false)
  const [mic,setMic]=useState(false),[status,say]=useState(''),[audio,setAudio]=useState<File|null>(null),[url,setUrl]=useState('')
  const undo=useRef<Y.UndoManager|null>(null),strokeOrigin=useRef({})
  useEffect(()=>{
    const manager=new Y.UndoManager(takesOf(doc),{trackedOrigins:new Set([strokeOrigin.current]),captureTimeout:0})
    undo.current=manager
    return()=>{manager.destroy();undo.current=null}
  },[doc])
  const rec=useRef<Recognizer|null>(null)
  const layout=screenplayLayout(doc),scene=layout.scenes.find(s=>s.id===chosen)||layout.scenes[0]
  const available=[...takesOf(doc)].filter(([,t])=>(t.get('scriptId')||'main')===scriptId&&t.get('sceneId')===scene?.id&&t.get('language')===language).sort((a,b)=>Number(a[1].get('number'))-Number(b[1].get('number'))||a[0].localeCompare(b[0]))
  const active=available.find(([id])=>id===selected)||available.at(-1),take=active?.[1]
  const shotNumber=shotChoice?.scene===scene?.id&&shotChoice?.lang===language?shotChoice.number:Number(take?shotLabel(take):1)
  const manualTake=shotChoice?.scene===scene?.id&&shotChoice?.lang===language?shotChoice.take:undefined
  const nextTake=1+Math.max(0,...available.filter(([,t])=>Number(shotLabel(t))===shotNumber).map(([,t])=>Number(t.get('number'))))
  const ledger=coverageLedger(doc,language,scriptId)
  const summary=(sceneOnly?ledger.scenes.filter(s=>s.id===scene?.id):ledger.scenes).reduce((a,s)=>({words:a.words+s.words,covered:a.covered+s.covered}),{words:0,covered:0})
  function newShot(){
    if(readOnly||!scene)return
    setInline(null);setAdjust('');setPan(false);show('script')
    chooseShot({scene:scene.id,lang:language,number:1+Math.max(shotNumber,...available.map(([,t])=>Number(shotLabel(t))))})
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){if(e.key==='Escape'){setInline(null);return}
      if(mode==='takes'&&e.key.toLowerCase()==='n'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&workspace.current?.getClientRects().length&&!(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"],dialog')){e.preventDefault();newShot()}}
    function outside(e:Event){if(!inlineRef.current?.contains(e.target as Node)&&!(e.target as HTMLElement)?.closest('.shoot-bar'))setInline(null)}
    window.addEventListener('keydown',key);document.addEventListener('pointerdown',outside)
    return()=>{window.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside)}
  })
  const cameraKey=JSON.stringify([scene?.id,language,shotNumber]),shotSetups=doc.getMap<string>('shotSetups')
  const inlineTake=inline&&takesOf(doc).get(inline.id)
  function goScene(id:string){choose(id);setFocus(v=>({id,tick:v.tick+1}))}
  function editMark(id:string,rect:DOMRect,focusNotes=false){
    openTake(id)
    if(focusNotes&&!readOnly){setInline(null);show('details');openTakes?.();requestEdit(n=>n+1);return}
    show('script');setInline({id,x:Math.max(6,Math.min(window.innerWidth-316,rect.right+320>window.innerWidth?rect.left-314:rect.right+10)),y:Math.max(6,Math.min(window.innerHeight-355,rect.top))})

  }
  useEffect(()=>{
    if(editRequest&&panel==='details')detailsRef.current?.querySelector<HTMLInputElement>('[aria-label="Take description"]')?.focus({preventScroll:true})
  },[editRequest,takeHost])
  function openTake(id:string){const t=takesOf(doc).get(id);if(t){choose(String(t.get('sceneId')));setLanguage(String(t.get('language')));select(id);chooseShot({scene:String(t.get('sceneId')),lang:String(t.get('language')),number:Number(shotLabel(t))});show('details')}}
  function stroke(items:Mark[],x:number,point?:{x:number;y:number}){
    if(readOnly||!items.length)return
    if(adjust){
      const editing=takesOf(doc).get(adjust)
      if(!editing){setAdjust('');return}
      if(items.some(m=>layout.sceneFor.get(m.id)!==editing.get('sceneId'))){say('Choose both endpoints in the take’s scene.');return}
      doc.transact(()=>{marksOf(editing).clear();recordMarks(doc,editing,items);editing.set('strokeX',x)},strokeOrigin.current)
      setAdjust('');say('');return
    }
    if(manualTake&&items.some(m=>layout.sceneFor.get(m.id)===scene.id)&&available.some(([,t])=>Number(shotLabel(t))===shotNumber&&Number(t.get("number"))===manualTake)){say("That take already exists for this shot. Choose another take number.");return}
    const last=recordStroke(doc,language,author,items,x,undefined,strokeOrigin.current,{scene:scene.id,number:shotNumber,take:manualTake,scriptId})
    if(last){setInline(null);chooseShot({scene:String(takesOf(doc).get(last)!.get("sceneId")),lang:language,number:Number(shotLabel(takesOf(doc).get(last)!))});choose(String(takesOf(doc).get(last)!.get('sceneId')));select(last);if(point){show('script');setInline({id:last,x:Math.max(6,Math.min(window.innerWidth-316,point.x+320>window.innerWidth?point.x-315:point.x+10)),y:Math.max(6,Math.min(window.innerHeight-355,point.y+5))})}else{show('details');openTakes?.()}}
  }
  const rows:Passage[]=[]
  for(const group of scene?.rows||[]){
    for(const column of ('entry' in group?[[group.entry]]:group.columns)){
      let speaker=rows.at(-1)?.speaker||''
      for(const entry of column){
        const value=languagePassage(doc,entry.id,language)
        if(entry.type==='Character')speaker=value||String(entry.text)
        rows.push({id:entry.id,text:value,type:entry.type,speaker})
      }
    }
  }
  const changed=take?[...marksOf(take).values()].filter(m=>{const r=rows.find(r=>r.id===m.id);return !r||location(m,r.text)===null}).length:0
  useEffect(()=>{if(initialScene)goScene(initialScene)},[initialScene])
  useEffect(()=>{const update=()=>refresh(n=>n+1);doc.on('update',update);return()=>doc.off('update',update)},[doc])
  useEffect(()=>{setTranscript(String(take?.get('transcript')||''));review([]);check([]);say('');setMic(false);confirmRemove(false);setAudio(null)
    return()=>{if(rec.current){rec.current.onresult=null;rec.current.onerror=null;rec.current.onend=null;rec.current.abort();rec.current=null}}
  },[doc,scene?.id,active?.[0],language,readOnly])
  useEffect(()=>{if(!audio){setUrl('');return}const local=URL.createObjectURL(audio);setUrl(local);return()=>URL.revokeObjectURL(local)},[audio])
  const editable=!!take&&!readOnly
  function listen(){
    if(!editable)return
    if(rec.current){rec.current.stop();return}
    const Engine=speechEngine();if(!Engine){say('Live transcription is unavailable in this browser. Paste a transcript or mark the lines while listening.');return}
    const engine=new Engine();rec.current=engine;engine.lang=language;engine.continuous=true;engine.interimResults=false
    engine.onresult=e=>{let words='';for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)words+=' '+e.results[i][0].transcript;if(words){setTranscript(t=>(t+words).trim());review([])}}
    engine.onerror=e=>say('Microphone: '+e.error+'. You can paste a transcript or mark the script directly.')
    engine.onend=()=>{rec.current=null;setMic(false)}
    try{engine.start();setMic(true);say('Listening. Stop when the take finishes, then review the matches.')}catch{rec.current=null;setMic(false);say('Microphone could not start. You can paste a transcript.')}
  }
  const tabs=<div className="cvTabs">{[['plan','Planning script'],['takes','Shooting script']].map(([key,name])=><button key={key} aria-pressed={mode===key} onClick={()=>{setInline(null);setAdjust('');setMode(key);if(!takeHost)openTakes?.()}}>{name}</button>)}</div>
  if(!scene)return <section className="shoot-work">{tabs}<PlanMenu {...{readOnly}} choices={scripts} value={scriptId} name="Shooting script" select={id=>{setScript(id);select('');setInline(null);chooseShot(null);setAdjust('')}}/><p>Add a scene heading to begin a take.</p></section>
  const details=<aside ref={detailsRef} className="shoot-log" aria-label="Take list"><header><h3>Takes</h3></header>
      {!ledger.scenes.some(s=>(!sceneOnly||s.id===scene.id)&&s.takes.length)&&<p>Click the beginning and end of a passage to log a take.</p>}
      {take&&<><div className="shoot-detail-head"><h3>Scene {scene.number||layout.scenes.indexOf(scene)+1}</h3><span>{coveragePercent(takeCoveredWords(doc,take),ledger.scenes.find(s=>s.id===scene.id)?.words||0)}% of scene</span></div>
      <label>Shot label<input disabled={readOnly} value={String(take.get('shotName')||shotLabel(take))} onChange={e=>take.set('shotName',e.target.value)}/></label><label>Take name<input placeholder={'Take '+take.get('number')} disabled={readOnly} value={String(take.get('name')||'')} onChange={e=>take.set('name',e.target.value)}/></label>
      <TakeFeedback doc={doc} id={active![0]} take={take} readOnly={readOnly}/>
      {!readOnly&&<button onClick={()=>{setAdjust(adjust?'':active![0]);setPan(false);show('details')}}>{adjust?'Cancel endpoint edit':'Edit endpoints'}</button>}
      <label>Recording filename<input disabled={readOnly} value={String(take.get('filename')||'')} onChange={e=>take.set('filename',e.target.value)}/></label>
      {changed>0&&<p>{changed} recorded {changed===1?'passage has':'passages have'} changed in the script. Mark the revised lines to update coverage.</p>}
      {!readOnly&&<><details className="shoot-audio"><summary>Audio and transcript</summary><label className="shoot-file"><Headphones size={15}/>Open audio for playback<input type="file" accept="audio/*" onChange={e=>{const f=e.target.files?.[0];if(f){setAudio(f);take.set('filename',f.name)}}}/></label>{url&&<audio controls src={url}/>}
      <h3>Match spoken dialogue</h3><p>Record a transcript with your browser’s speech service, or paste the words below. Check the matched lines before adding them to the take.</p>
      <button onClick={listen}>{mic?<Square size={15}/>:<Mic size={15}/>} {mic?'Stop microphone':'Start microphone'}</button>
      <textarea aria-label="Take transcript" lang={language} placeholder="Paste or dictate dialogue…" value={transcript} onChange={e=>{setTranscript(e.target.value);review([])}}/>
      <button disabled={!transcript.trim()||mic} onClick={()=>{const found=suggestCoverage(rows,transcript);review(found);check(found.flatMap((v,i)=>v.ambiguous?[]:[i]));say(found.length?'Review the matches below.':'No matching dialogue in this scene. Mark a passage manually or edit the transcript.')}}>Find matches</button>
      {!!proposals.length&&<div className="shoot-matches">{proposals.map((p,i)=><label key={i}><input type="checkbox" checked={checked.includes(i)} onChange={e=>check(c=>e.target.checked?[...c,i]:c.filter(j=>j!==i))}/><span><b>{p.speaker} · line {rows.findIndex(r=>r.id===p.mark.id)+1}</b>{p.mark.quote}{p.ambiguous&&<small>Repeated phrase · choose its line</small>}</span></label>)}<button disabled={!checked.length} onClick={()=>{const valid=checked.flatMap(i=>{const m=proposals[i].mark,r=rows.find(r=>r.id===m.id);return r&&r.text.slice(m.start,m.start+m.quote.length)===m.quote?[m]:[]});doc.transact(()=>{recordMarks(doc,take,valid);take.set('transcript',transcript)});review([]);say(valid.length+' passages marked.')}}>Mark selected passages</button></div>}
      <p role="status">{status}</p></details>
      {remove?<div className="shoot-remove"><span>Remove Take {String(take.get('number'))} and its marks?</span><button onClick={()=>{if(active)takesOf(doc).delete(active[0]);confirmRemove(false);show('script')}}>Remove take</button><button onClick={()=>confirmRemove(false)}>Keep take</button></div>:<button onClick={()=>confirmRemove(true)}>Delete this take…</button>}</>}</>}      {ledger.scenes.filter(s=>!sceneOnly||s.id===scene.id).filter(s=>s.takes.length).map(s=><section className="shot-list" key={s.id}><h4>{s.number} · {s.heading}</h4>{s.takes.map(([id,t])=><div key={id} className="cvTake"><button aria-pressed={active?.[0]===id} onDoubleClick={e=>editMark(id,e.currentTarget.getBoundingClientRect(),true)} onClick={()=>{openTake(id);goScene(s.id);setAdjust('')}}>Shot {String(t.get('shotName')||shotLabel(t))} · {takeName(t)}<span>{[takeShotCode(t)].filter(Boolean).join(" · ")}</span><small data-rating={String(t.get('rating'))}>{String(t.get('rating')||'')}</small></button><input aria-label="Edit take description" onDoubleClick={e=>e.currentTarget.select()} readOnly={readOnly} placeholder="Description" value={String(t.get('description')||'')} onChange={e=>t.set('description',e.currentTarget.value)}/><TakePhoto {...{doc,id,readOnly}}/></div>)}</section>)}
</aside>
  if(mode==='plan')return <PlanningScript {...{doc,readOnly,language,takeHost,tabs,initialScene:scene.id}}/>
  return <section ref={workspace} className="shoot-work" aria-label="Shooting coverage">
    <header className="shoot-head">{tabs}<PlanMenu {...{readOnly}} choices={scripts} value={scriptId} name="Shooting script" select={id=>{setScript(id);select('');setInline(null);chooseShot(null);setAdjust('')}}/>{finish&&<button onClick={finish}>Finish marking</button>}<span className="shoot-percent" title={summary.covered+' of '+summary.words+' screenplay words covered'}>{coveragePercent(summary.covered,summary.words)}% <small>{sceneOnly?'scene':'script'} coverage</small></span></header>
    <div className="shoot-tools"><select aria-label="Coverage range" value={sceneOnly?scene.id:''} onChange={e=>{setAdjust('');limit(!!e.target.value);if(e.target.value)goScene(e.target.value)}}><option value="">All scenes</option>{layout.scenes.map((s,i)=><option key={s.id} value={s.id}>{s.number||i+1} · {s.heading||'Untitled'}</option>)}</select>
    {languageOptions(doc).length>1&&<select aria-label="Coverage language" value={language} onChange={e=>setLanguage(e.target.value)}>{languageOptions(doc).map(l=><option key={l.code} value={l.code}>{l.name}</option>)}</select>}
    {!readOnly&&<><button type="button" aria-pressed={!pan&&panel!=='log'} title="Draw a coverage line" onClick={()=>{setPan(false);show('script')}}><PencilLine size={15}/>Mark</button><button title="Scroll the screenplay" aria-label="Scroll the screenplay" aria-pressed={pan} onClick={()=>{setAdjust('');setPan(true);show('script')}}><Hand size={15}/></button>
    <button aria-label="Undo last coverage line" title="Undo last coverage line" disabled={!undo.current?.canUndo()} onClick={()=>undo.current?.undo()}><Undo2 size={15}/></button>
    <label>Shot <input aria-label="Shot number to record" type="number" min="1" max="9999" value={shotNumber} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isInteger(n)&&n>0&&n<=9999)chooseShot({scene:scene.id,lang:language,number:n})}}/></label>
    <button type="button" title="New shot (N)" aria-keyshortcuts="N" onClick={newShot}>New shot <kbd>N</kbd></button><label>Take <input aria-label="Take number to record" type="number" min="1" value={manualTake??nextTake} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isSafeInteger(n)&&n>0)chooseShot({scene:scene.id,lang:language,number:shotNumber,take:n})}}/></label></>}
    {!readOnly&&<div className="shot-setups" role="group" aria-label="Camera setup"><select aria-label="Camera for new takes" value={shotSetups.get(cameraKey)||''} onChange={e=>shotSetups.set(cameraKey,e.target.value)}><option value="">Camera</option>{shotTypes.map(([name,code])=><option key={name} value={name}>{code} · {name}</option>)}</select></div>}
    <button type="button" aria-pressed={margin} onClick={()=>setMargin(!margin)}>Margin marks</button>
    <button aria-pressed={panel==='log'} onClick={()=>show(panel==='log'?'script':'log')}><NotebookText size={15}/>Shooting takes</button>
    {take&&!takeHost&&<button aria-pressed={panel==='details'} onClick={()=>{show('details');openTakes?.()}}>{takeName(take)} · details</button>}</div>
    {panel==='log'?<ShootingTakesLog scriptId={scriptId} readOnly={readOnly} doc={doc} open={(sid,id)=>{openTake(id);goScene(sid)}}/>:<>
    {!readOnly&&!pan&&<p className="shoot-tip">{adjust?'Click the new beginning and end of this take.':'Click the beginning, then the end of a take.'} {status}</p>}
    <div className="shoot-scroll"><CoverageManuscript previewName={'S'+shotNumber+' · Take '+(manualTake??nextTake)} moveTake={(id,items,x)=>{const t=takesOf(doc).get(id);if(readOnly||!t||!items.length)return;doc.transact(()=>{marksOf(t).clear();recordMarks(doc,t,items);t.set('strokeX',x)},strokeOrigin.current);select(id);setInline(null)}} key={[scriptId,adjust,language,sceneOnly?scene.id:""].join("/")} doc={doc} language={language} sceneFilter={sceneOnly?scene.id:''} focusScene={focus.id} focusRequest={focus.tick} readOnly={readOnly} selected={active?.[0]||''} pan={pan} marks={ledger.marks} margin={margin} onTake={editMark} onStroke={stroke}/></div>
    {inline&&inlineTake&&createPortal(<div className="inline-take" role="dialog" aria-label="Take feedback" ref={inlineRef} style={{left:inline.x,top:inline.y}}><header><strong>Shot {shotLabel(inlineTake)} · {takeName(inlineTake)} <small>{takeShotCode(inlineTake)}</small></strong><button aria-label="Close take feedback" onClick={()=>setInline(null)}><X size={14}/></button></header><TakeFeedback doc={doc} take={inlineTake} id={inline.id} readOnly={readOnly}/><details><summary>Scene description</summary><textarea aria-label="Scene description" readOnly={readOnly} value={String(doc.getMap('sceneCardInfo').get(String(inlineTake.get('sceneId')))||'')} onChange={e=>writeField(doc.getMap('sceneCardInfo'),String(inlineTake.get('sceneId')),e.target.value)}/></details>{!readOnly&&<button onClick={()=>{setAdjust(inline.id);setPan(false);setInline(null)}}>Edit endpoints</button>}</div>,document.body)}
    {!takeHost&&panel==='details'&&details}</>} {takeHost&&createPortal(details,takeHost)}</section>
}
