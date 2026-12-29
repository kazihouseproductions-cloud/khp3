type Pair = { sourceLanguage:string;targetLanguage:string }
export type DeviceAvailability='unavailable'|'downloadable'|'downloading'|'available'
export type DeviceTranslator={
  translate:(text:string,options?:{signal?:AbortSignal})=>Promise<string>
  destroy:()=>void
}
type TranslatorFactory={
  availability:(pair:Pair)=>Promise<DeviceAvailability>
  create:(options:Pair&{signal:AbortSignal;monitor:(target:EventTarget)=>void})=>Promise<DeviceTranslator>
}
function browserTranslator(){return (globalThis as unknown as {Translator?:TranslatorFactory}).Translator}
export async function deviceAvailability(source:string,target:string):Promise<DeviceAvailability>{
  try{return await browserTranslator()?.availability({sourceLanguage:source,targetLanguage:target})||'unavailable'}catch{return 'unavailable'}
}
export function createDeviceTranslator(source:string,target:string,signal:AbortSignal,onDownload:(percent:number)=>void){
  const factory=browserTranslator()
  if(!factory)throw Error('This browser does not support on-device translation.')
  return factory.create({sourceLanguage:source,targetLanguage:target,signal,monitor:monitor=>{
    monitor.addEventListener('downloadprogress',event=>{
      const loaded=(event as ProgressEvent).loaded
      if(Number.isFinite(loaded)&&loaded>=0)onDownload(Math.round(Math.min(1,loaded)*100))
    })
  }})
}
export function googlePassageLink(source:string,target:string,text:string){
  const url=new URL('https://translate.google.com/')
  url.search=new URLSearchParams({sl:source,tl:target,op:'translate',...(text.length<=4500?{text}:{})}).toString()
  return url.toString()
}
