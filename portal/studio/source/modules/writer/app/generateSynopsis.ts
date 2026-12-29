import type {SceneSpan} from './sceneLayout'
import {sceneMaterial,type Synopsis} from './sceneSynopsis'

type Provider='LanguageModel'|'Summarizer'
type Model={prompt?:(input:string,options:object)=>Promise<string>;summarize?:(input:string,options:object)=>Promise<string>;destroy?:()=>void}
type Factory={availability:(options:object)=>Promise<string>;create:(options:object)=>Promise<Model>}
type Progress={addEventListener:(name:string,callback:(event:{loaded:number})=>void)=>void}
type Controls={signal?:AbortSignal;download?:Provider;status?:(message:string)=>void}
export type Generation={draft:Synopsis;message:string;download?:Provider}

const instruction='Write one or two short sentences of screenplay synopsis in the language of the scene. Describe who does what and the outcome that the scene establishes. Use only the supplied scene. Return plain prose, up to 40 words, with no heading.'
function sceneLanguage(text:string) {
  const threshold=Math.max(2,(text.match(/\p{L}/gu)?.length||0)*.28)
  const enough=(pattern:RegExp)=>(text.match(pattern)?.length||0)>=threshold
  if(enough(/\p{Script=Bengali}/gu))return 'bn'
  if(enough(/\p{Script=Devanagari}/gu))return 'hi'
  if(/[ぁ-ゟ゠-ヿ]/u.test(text)&&enough(/[ぁ-ゟ゠-ヿ\p{Script=Han}]/gu))return 'ja'
  if(enough(/\p{Script=Hangul}/gu))return 'ko'
  if(enough(/\p{Script=Han}/gu))return 'zh'
  if(/[¿¡]|\b(?:ella|mientras|hacia|pero|del|una|los|las)\b/iu.test(text))return 'es'
  if(/\b(?:elle|dans|pour|avec|mais|une|les|des)\b/iu.test(text))return 'fr'
  if(/\b(?:der|das|und|mit|den|eine|sich)\b/iu.test(text))return 'de'
  if(/\b(?:the|with|and|her|his|she|he|a|an|from|to)\b/iu.test(text))return 'en'
  return ''
}
function optionsFor(kind:Provider,language:string) {
  if(kind==='LanguageModel')return {
    expectedInputs:[{type:'text',languages:language&&language!=='en'?['en',language]:['en']}],
    ...(language?{expectedOutputs:[{type:'text',languages:[language]}]}:{}),
    initialPrompts:[{role:'system',content:instruction}],
  }
  return {type:'tldr',format:'plain-text',length:'short',sharedContext:instruction,expectedContextLanguages:['en'],
    ...(language?{expectedInputLanguages:[language],outputLanguage:language}:{})}
}
function nativeModels() {return globalThis as typeof globalThis & Partial<Record<Provider,Factory>>}
// Keep the beginning, middle and outcome when a screenplay scene exceeds the model input budget.
function excerpt(input:string,limit:number) {
  const chars=Array.from(input)
  if(chars.length<=limit)return input
  const size=Math.floor(limit/3),mid=Math.floor((chars.length-size)/2)
  return [chars.slice(0,size),chars.slice(mid,mid+size),chars.slice(-size)].map(s=>s.join('')).join('\n[…]\n')
}
function tidy(text:string) {
  const clean=text.trim().replace(/^(?:(?:scene )?(?:synopsis|summary)\s*[:–-]\s*|[-*]\s+)/i,'').replace(/\s+/gu,' ').trim()
  const sentences=(clean.match(/[^.!?।。！？]+(?:[.!?।。！？]+[”’"')]*|$)/gu)||[clean]).slice(0,2).join('').trim()
  if(sentences.length<=290)return sentences
  const chars=Array.from(sentences).slice(0,286).join('')
  return (chars.lastIndexOf(' ')>200?chars.slice(0,chars.lastIndexOf(' ')):chars)+'…'
}
function bounded<T>(task:Promise<T>,signal:AbortSignal,ms:number):Promise<T> {
  return new Promise((resolve,reject)=>{
    const end=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
    const abort=()=>{end();reject(new Error('Cancelled'))}
    const timer=setTimeout(()=>{end();reject(new Error('Timed out'))},ms)
    if(signal.aborted)abort()
    else signal.addEventListener('abort',abort,{once:true})
    task.then(v=>{end();resolve(v)},error=>{end();reject(error)})
  })
}
async function run(kind:Provider,input:string,language:string,controls:Controls) {
  const factory=nativeModels()[kind]
  if(!factory)throw new Error('Unavailable')
  const ctrl=new AbortController(),cancel=()=>ctrl.abort(),{signal,status}=controls
  if(signal?.aborted)throw new Error('Cancelled')
  signal?.addEventListener('abort',cancel,{once:true})
  let session:Model|undefined
  try{
    status?.(controls.download?'Preparing the on-device model…':'Generating on this device…')
    const options={...optionsFor(kind,language),signal:ctrl.signal,monitor:(monitor:Progress)=>monitor.addEventListener('downloadprogress',e=>{
      if(!ctrl.signal.aborted)status?.(e.loaded<1?'Downloading model · '+Math.round(e.loaded*100)+'%':'Generating on this device…')
    })}
    session=await bounded(factory.create(options).then(m=>{if(ctrl.signal.aborted){m.destroy?.();throw new Error('Cancelled')}return m}),ctrl.signal,controls.download?300_000:20_000)
    const generate=(body:string)=>kind==='LanguageModel'?session!.prompt!(body,{signal:ctrl.signal}):session!.summarize!(body,{context:instruction,signal:ctrl.signal})
    let result:string
    try {result=await bounded(generate(excerpt(input,8500)),ctrl.signal,35_000)}
    catch(error){
      if(ctrl.signal.aborted||(error as Error)?.name!=='QuotaExceededError')throw error
      result=await bounded(generate(excerpt(input,1500)),ctrl.signal,35_000)
    }
    const text=tidy(result)
    if(!text||(language==='bn'&&!/\p{Script=Bengali}/u.test(text)))throw new Error('No synopsis in the source language')
    return text
  } finally {signal?.removeEventListener('abort',cancel);ctrl.abort();try{session?.destroy?.()}catch{}}
}
export async function generateSynopsis(scene:SceneSpan,controls:Controls={}):Promise<Generation> {
  const material=sceneMaterial(scene)
  const draft:Synopsis={text:material.automatic,source:'Automatic synopsis'}
  if(!material.text)return {draft,message:'Add scene action or dialogue to generate a summary.'}
  const language=sceneLanguage(material.text),input=material.input
  const signal=controls.signal||new AbortController().signal
  const generated=(text:string):Generation=>({draft:{text,source:'Browser AI'},message:'Generated on this device.'})
  if(controls.download){
    // create() runs in the download button's click handler, with active user activation.
    try{return generated(await run(controls.download,input,language,controls))}
    catch{return {draft,message:'The on-device model could not finish. The automatic summary is ready.'}}
  }
  const providers:Provider[]=['LanguageModel','Summarizer']
  const states=await Promise.all(providers.map(async kind=>{
    const factory=nativeModels()[kind]
    try{return factory?await bounded(factory.availability(optionsFor(kind,language)),signal,1500):'unavailable'}
    catch{return 'unavailable'}
  }))
  let attempted=false
  for(let i=0;i<providers.length&&!signal.aborted;i++){
    if(states[i]!=='available')continue
    attempted=true
    try{return generated(await run(providers[i],input,language,controls))}catch{}
  }
  const index=states.findIndex(s=>s==='downloadable'||s==='downloading')
  if(index>=0)return {draft,download:providers[index],message:'This browser can download an on-device AI model for this scene.'}
  return {draft,message:attempted?'On-device AI could not finish. The automatic summary is ready.':'On-device AI is unavailable for this scene. The automatic summary uses its action and dialogue.'}
}
