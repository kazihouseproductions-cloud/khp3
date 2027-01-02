// Reuse the PDF reader's bundled parser and worker. Manuscripts stay on this device.
type TextItem={str:string;transform:number[];width:number;height:number;dir?:string}
type Page={getTextContent:()=>Promise<{items:(TextItem|{type:string})[]}>;cleanup:()=>void}
type Detector={detect:(text:string)=>Promise<{detectedLanguage:string;confidence:number}[]>;destroy:()=>void}
type PDFLine={y:number;left:number;right:number;size:number;text:string}
export function pageText(items:TextItem[],script=false){
  const lines:PDFLine[]=[]
  const groups:{y:number;items:TextItem[]}[]=[]
  for(const item of items.filter(i=>i.str.trim()).sort((a,b)=>b.transform[5]-a.transform[5])){
    const y=item.transform[5],size=Math.max(1,item.height||Math.abs(item.transform[3]))
    const last=groups.at(-1)
    if(last&&Math.abs(last.y-y)<Math.max(1.5,size*.3))last.items.push(item)
    else groups.push({y,items:[item]})
  }
  for(const group of groups){
    const rtl=group.items.every(i=>i.dir==='rtl'),items=group.items.sort((a,b)=>(a.transform[4]-b.transform[4])*(rtl?-1:1))
    let previous:TextItem|undefined,text=''
    for(const item of items){
      const size=item.height||Math.abs(item.transform[3])||10
      const gap=previous?(rtl?previous.transform[4]-item.transform[4]-item.width:item.transform[4]-previous.transform[4]-previous.width):0
      text+=(gap>size*2.4?'\t':gap>size*.12&&!text.endsWith(' ')?' ':'')+item.str
      previous=item
    }
    const first=items[0];lines.push({y:group.y,left:first.transform[4],right:items.at(-1)!.transform[4],size:first.height,text})
  }
  if(script){
    const left=Math.min(...lines.map(l=>l.left))
    let speaking=false
    return lines.flatMap(l=>{
      const t=l.text.trim(),indent=l.left-left
      if(!t||/^\d+\.?$/.test(t))return []
      if(/^(?:\d+[A-Z]?\s+)?(?:INT|EXT|INT\/EXT|I\/E|EST)\b/i.test(t)){speaking=false;return ['','.'+t.replace(/^\d+[A-Z]?\s+/,'')]}
      if(!t.startsWith('(')&&!t.endsWith(':')&&t.length<52&&(indent>120||indent>55&&t===t.toUpperCase()&&/[A-Z]/.test(t))){speaking=true;return ['','@'+t]}
      if(speaking&&(indent>25||t.startsWith('(')))return [t]
      speaking=false
      return ['',t]
    }).join('\n')
  }
  return lines.filter(l=>!/^\s*\d+[.]?\s*$/.test(l.text)).map(l=>l.text.trim()).join('\n')
}
export async function pdfTranslationText(file:File,script=false){
  if(!file.size||file.size>20*1024*1024)throw Error('Choose a PDF up to 20 MB.')
  const base='/'
  const moduleURL=base+'pdf.min.mjs'
  const pdfjs=process.env.KHP_AUTH?await loadProjectPDF():await import(/* @vite-ignore */ moduleURL)
  if(!process.env.KHP_AUTH)pdfjs.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs'
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),...(process.env.KHP_AUTH?{}:{cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/'}),isEvalSupported:false})
  try{
    const pdf=await task.promise,parts:string[]=[]
    if(pdf.numPages>500)throw Error('Import up to 500 pages at a time.')
    let size=0
    for(let n=1;n<=pdf.numPages;n++){
      const page:Page=await pdf.getPage(n)
      try{const {items}=await page.getTextContent();const text=pageText(items.filter((i):i is TextItem=>'str' in i),script)
        size+=text.length;if(size>2000000)throw Error('Import one episode or a smaller PDF.')
        parts.push(text)
      }finally{page.cleanup()}
    }
    const body=parts.join('\n').trim()
    if(!body)throw Error('This PDF has no selectable text. Run OCR on the scan, then upload the searchable PDF.')
    return body
  }finally{await task.destroy()}
}
const scripts:[string,RegExp][]=[['bn',/\p{Script=Bengali}/gu],['hi',/\p{Script=Devanagari}/gu],['ar',/\p{Script=Arabic}/gu],['ru',/\p{Script=Cyrillic}/gu],['ta',/\p{Script=Tamil}/gu],['te',/\p{Script=Telugu}/gu],['ja',/[\p{Script=Hiragana}\p{Script=Katakana}]/gu],['ko',/\p{Script=Hangul}/gu],['zh',/\p{Script=Han}/gu],['en',/\p{Script=Latin}/gu]]
export async function suggestPdfLanguage(text:string,original:string){
  const source=original.split('-')[0],scores=new Map<string,number>()
  const samples=text.split(/[\n\t]+/).filter(l=>l.trim().length>=5).slice(0,160)
  const engine=(globalThis as typeof globalThis&{LanguageDetector?:{availability:()=>Promise<string>;create:()=>Promise<Detector>}}).LanguageDetector
  if(engine){
    let detector:Detector|undefined
    try{
      if(await engine.availability()==='available'){
        detector=await engine.create()
        for(const sample of samples.filter((_,i)=>i%Math.max(1,Math.floor(samples.length/16))===0).slice(0,18)){
          const best=(await detector.detect(sample))[0],code=best?.detectedLanguage.split('-')[0]
          if(code&&code!==source&&code!=='und'&&best.confidence>=.78)scores.set(code,(scores.get(code)||0)+best.confidence)
        }
      }
    }catch{/* The script-based suggestion also works offline. */}finally{detector?.destroy()}
  }
  if(scores.size)return [...scores].sort((a,b)=>b[1]-a[1])[0][0]
  const counts=scripts.map(([code,re])=>({code,n:[...text.matchAll(re)].length})).filter(s=>s.code!==source&&s.n>=4)
  if(counts.some(s=>s.code==='ja'))return 'ja'
  return counts.sort((a,b)=>b.n-a.n)[0]?.code||''
}

import {loadProjectPDF} from './projectPDFLibrary'
