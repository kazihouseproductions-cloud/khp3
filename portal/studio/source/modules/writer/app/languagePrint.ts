import {pageGeometry} from './pageGeometry'
import type * as Y from 'yjs'
import {orderedBlocks} from './model'
import {fontStack,sceneNumbers} from './writing'
import {inLanguageScope,languageColor,languageName,languageOptions,languagePassage,languageScope,originalLanguage,type LanguageDisplay} from './languageVersions'
import {encodePacketPDF,loadPacketFonts,packetFont,printPacketPages,wrapPacketText,type Ink,type PacketPage} from './actorPacketOutput'
import {exportName} from './FileExport'
import {downloadReport} from './reportWorkbook'

const rtlText=/^[\s\p{P}\d]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u
export function languagePrintPages(doc:Y.Doc,display:LanguageDisplay,title:string,ctx:CanvasRenderingContext2D):PacketPage[]{
  const original=originalLanguage(doc),target=languageOptions(doc).find(v=>v.code===display.language&&v.code!==original)?.code
  const mode=target?display.view:'original',scope=target?languageScope(doc,target):'all',numbers=sceneNumbers(doc)
  const dual=mode==='dual',columns=mode==='side',a4=doc.getMap('meta').get('paperSize')==='A4'
  const height=columns?(a4?595:612):(a4?842:792),width=columns?(a4?842:792):(a4?595:612)
  const geometry=pageGeometry(doc),left=geometry.left*72,right=width-geometry.right*72,gutter=26,bottom=height-geometry.bottom*72,step=12*geometry.spacing
  const top=Math.max(28,geometry.top*72)+12
  const column=columns?(right-left-gutter)/2:right-left
  const colors=new Map([original,...(target?[target]:[])].map(code=>[code,languageColor(doc,code)]))
  const pages:PacketPage[]=[]
  let y=top,current:PacketPage[]=[]
  function header(page:PacketPage,text:string,x:number,lineY:number,room:number,size=10,color='#536058'){
    ctx.font=packetFont(false,size,true)
    const first=wrapPacketText(ctx,text,room)[0]
    if(first)page.lines.push({x,y:lineY,text:first,size,bold:false,width:room,marked:false,header:true,color})
  }
  function newPages(){
    current=[]
    for(let side=0;side<(dual?2:1);side++){
      const language=(dual&&side===1||mode==='replace'?target:original)||original
      const page:PacketPage={width,height,language,lines:[]}
      pages.push(page);current.push(page)
      header(page,title,left,Math.min(32,top-24),right-left-55,11)
      if(geometry.numbered&&(geometry.first||pages.length>1))header(page,String(pages.length),right-19,Math.min(32,top-20),40)
      if(!target||dual||mode==='replace')header(page,languageName(language),left,Math.min(52,top-12),right-left,10,colors.get(language))
      else {
        const first=languageName(original)
        header(page,first,left,Math.min(52,top-12),column,10,colors.get(original))
        ctx.font=packetFont(false,10,true)
        header(page,languageName(target),columns?left+column+gutter:left+ctx.measureText(first).width+16,Math.min(52,top-12),column,10,colors.get(target))
      }
    }
    y=top
  }
  function run(text:string,lang:string,type:string,number:string,x:number,room:number,missing=false){
    const heading=type==='Scene Heading',size=12,bold=(heading||doc.getMap('languageBold').get(lang)===true)&&!missing
    const name=doc.getMap<string>('languageFonts').get(lang),font=name?fontStack(name).replace(/^"Cutroom Bengali", ("[^"]+")/,'$1, "Noto Sans Bengali"'):undefined
    const rtl=rtlText.test(text),dialogue=type==='Dialogue',character=type==='Character',paren=type==='Parenthetical'
    const leading=character?(columns?0:.34):paren?.25:dialogue?.165:0,trailing=paren?.25:dialogue?.21:0
    const start=x+room*(rtl?trailing:leading),length=room*(1-leading-trailing)
    const ink:Ink[]=[]
    ctx.font=packetFont(bold,size,false,font)
    const content=(number?number+'   ':'')+text
    for(const part of wrapPacketText(ctx,content,length)){
      const measured=ctx.measureText(part).width
      const offset=type==='Centered'||columns&&character?(length-measured)/2:type==='Transition'||rtl?length-measured:0
      ink.push({x:start+offset,y:0,text:part,bold,font,size,width:measured,marked:false,rtl,color:missing?'#777e78':colors.get(lang)})
    }
    return ink
  }
  newPages()
  for(const block of orderedBlocks(doc)){
    const id=block.get('id'),type=block.get('type'),source=block.get('text').toString(),eligible=!!target&&inLanguageScope(type,scope)
    const translated=eligible?languagePassage(doc,id,target!):source,missing=eligible&&!!source.trim()&&!translated.trim()
    const number=type==='Scene Heading'&&doc.getMap('meta').get('sceneNumbers')!==false?numbers.get(id)||'':'',space=type==='Dialogue'||type==='Parenthetical'?0:9
    const split=columns&&eligible&&type!=='Character'
    const originalLines=run(source,original,type,number,left,split?column:right-left)
    const outputLines=run(missing?'[Translation missing]':translated,eligible?target!:original,type,number,split?left+column+gutter:left,split?column:right-left,missing)
    // Every subrow shares one logical passage. A long translation can break
    // across pages without putting its next original passage on the wrong spread.
    let tracks:Ink[][]
    if(dual||split)tracks=[originalLines,outputLines]
    else if(columns&&type==='Character'&&eligible)tracks=[[...originalLines,...(missing||source===translated?[]:outputLines)]]
    else if(mode==='inline'&&eligible)tracks=[[...originalLines,...outputLines]]
    else tracks=[mode==='replace'?outputLines:originalLines]
    const length=Math.max(...tracks.map(t=>t.length))
    const keepAfter=type==='Character'||type==='Scene Heading'||type==='Parenthetical'?1:0
    if(y+space+(Math.min(3,length)+keepAfter-1)*step>bottom)newPages()
    else if(y>top)y+=space
    for(let i=0;i<length;i++){
      if(y>bottom)newPages()
      for(const [j,track] of tracks.entries()){
        const line=track[i]
        if(line?.text)current[dual?j:0].lines.push({...line,y})
      }
      y+=step
    }
  }
  return pages
}
function scriptTitle(doc:Y.Doc,title?:string){return title||String(doc.getMap('meta').get('title')||'Screenplay')}
async function pagesFor(doc:Y.Doc,display:LanguageDisplay,title:string){
  await loadPacketFonts()
  const ctx=document.createElement('canvas').getContext('2d')
  if(!ctx)throw new Error('This browser could not lay out the PDF.')
  return languagePrintPages(doc,display,title,ctx)
}
export async function printLanguageScript(doc:Y.Doc,display:LanguageDisplay,title?:string){
  const win=window.open('','_blank')
  if(!win)throw new Error('Allow the print window, or use Download PDF in Languages.')
  win.opener=null
  try{
    const name=scriptTitle(doc,title)
    await printPacketPages(win,await pagesFor(doc,display,name),name)
  }catch(e){win.close();throw e}
}
export async function downloadLanguagePDF(doc:Y.Doc,display:LanguageDisplay,title?:string){
  const name=scriptTitle(doc,title),source=originalLanguage(doc),target=display.language
  const langs=target&&target!==source?(display.view==='replace'?target:source+'-'+target):source
  const layout={inline:'Underneath',side:'Side by side',dual:'Facing pages',replace:'Screenplay'}[display.view]
  const bytes=await encodePacketPDF(await pagesFor(doc,display,name))
  downloadReport(exportName(name+' - '+langs+' - '+layout,'pdf'),bytes,'application/pdf')
}
