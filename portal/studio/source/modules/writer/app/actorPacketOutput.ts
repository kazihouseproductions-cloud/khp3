import {zipSync,strToU8} from 'fflate'
import {exportName} from './FileExport'
import type {ReportTable} from './reportWorkbook'
import type {PacketPart,ReportLine} from './reportData'

export type Material={name:string;parts:PacketPart[];tables?:ReportTable[]}
export type Ink={x:number;y:number;text:string;size:number;bold:boolean;width:number;marked:boolean;header?:boolean;font?:string;color?:string;rtl?:boolean}
export type PacketPage={width:number;height:number;lines:Ink[];language:string}
const bodyFont='"Courier New","Liberation Mono","Noto Sans Bengali",monospace'
const headerFont='Arial,"Liberation Sans","DejaVu Sans","Noto Sans Bengali",sans-serif'
export const packetFont=(bold:boolean,size:number,header=false,font?:string)=>(bold?'bold ':'')+size+'px '+(font||(header?headerFont:bodyFont))
const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'})
const paint='#fff093',step=16
const points=(v:number)=>Number(v.toFixed(2))
function context(){
  const ctx=document.createElement('canvas').getContext('2d')
  if(!ctx)throw new Error('Your browser could not create the printable page.')
  return ctx
}
export async function loadPacketFonts(){
  if(document.fonts)await Promise.all([document.fonts.load('12px "Noto Sans Bengali"','বাংলা'),document.fonts.load('bold 12px "Noto Sans Bengali"','বাংলা')])
}
export function wrapPacketText(ctx:CanvasRenderingContext2D,text:string,width:number){
  const result:string[]=[]
  for(const paragraph of text.split(/\r?\n/)){
    let line=''
    for(const word of paragraph.trim().split(/\s+/)){
      if(!word)continue
      const joined=line?line+' '+word:word
      if(ctx.measureText(joined).width<=width){line=joined;continue}
      if(line){result.push(line);line=''}
      if(ctx.measureText(word).width<=width){line=word;continue}
      for(const {segment} of graphemes.segment(word)){
        if(line&&ctx.measureText(line+segment).width>width){result.push(line);line=''}
        line+=segment
      }
    }
    result.push(line)
  }
  return result
}
export async function packetPages(material:Material){
  await loadPacketFonts()
  const ctx=context(),pages:PacketPage[]=[]
  for(const table of material.tables||[]){
    const width=842,height=595,left=32,content=width-2*left
    const weights=table.columns.map((title,i)=>{
      const lengths=table.rows.slice(0,120).map(row=>String(row[i]??'').length).sort((a,b)=>a-b)
      return Math.max(6,Math.min(36,Math.max(title.length,lengths[Math.floor(lengths.length*.8)]||0)))
    })
    const total=weights.reduce((sum,w)=>sum+w,0),widths=weights.map(w=>w/total*content)
    let page:PacketPage,baseline=0
    function tablePage(){
      page={width,height,language:'',lines:[]};pages.push(page)
      page.lines.push({x:left,y:32,text:table.name,size:16,bold:true,header:true,width:content,marked:false},
        {x:width-55,y:32,text:String(pages.length),size:9,bold:false,header:true,width:24,marked:false})
      baseline=58
      ctx.font=packetFont(true,9,true)
      const labels=table.columns.map((title,i)=>wrapPacketText(ctx,title,widths[i]-6))
      let x=left
      for(const [i,lines] of labels.entries()){
        lines.forEach((text,k)=>page.lines.push({x,y:baseline+12*k,text,size:9,bold:true,header:true,width:ctx.measureText(text).width,marked:false}))
        x+=widths[i]
      }
      baseline+=12*Math.max(...labels.map(c=>c.length))+5
    }
    tablePage()
    for(const row of table.rows){
      ctx.font=packetFont(false,9,true)
      const cells=table.columns.map((_,i)=>wrapPacketText(ctx,String(row[i]??''),widths[i]-6)),length=Math.max(...cells.map(c=>c.length))
      if(baseline+Math.min(length,3)*12>height-32)tablePage()
      for(let j=0;j<length;j++){
        if(baseline>height-32)tablePage()
        let x=left
        for(const [i,lines] of cells.entries()){
          if(lines[j])page!.lines.push({x,y:baseline,text:lines[j],size:9,bold:false,header:true,width:widths[i]-6,marked:false})
          x+=widths[i]
        }
        baseline+=12
      }
      baseline+=4
    }
  }
  for(const part of material.parts){
    const width=part.a4?595:612,height=part.a4?842:792
    const left=70,right=width-56,maxY=height-54
    let y=68,page:PacketPage
    function newPage(){
      const pageNum=pages.length+1
      page={width,height,language:part.language,lines:[]};pages.push(page);y=67
      const add=(text:string,x:number,limit:number,bold:boolean)=>{
        ctx.font=packetFont(bold,10,true)
        const label=wrapPacketText(ctx,text,limit)[0]
        page.lines.push({x,y:33,size:10,bold,text:label,width:ctx.measureText(label).width,marked:false,header:true})
      }
      add(part.episode,left,(right-left)*.48,true)
      add(material.name,left+(right-left)*.5,(right-left)*.38,false)
      add(String(pageNum),right-16,30,false)
    }
    newPage()
    for(const row of part.rows){
      const dual=row.parts.length===2,column=(right-left-(dual?20:0))/(dual?2:1)
      const runs=row.parts.map((group,side)=>{
        const data:{line:ReportLine;text:string;x:number;width:number;bold:boolean}[]=[]
        for(const [index,line] of group.entries()){
          const heading=line.type==='Scene Heading',character=line.type==='Character',direction=line.type==='Parenthetical',dialogue=line.type==='Dialogue'
          const indent=dual?character?.16:direction?.10:0:character?.37:direction?.26:dialogue?.18:0
          const measure=dual?column*(1-indent):column*(character?.59:direction?.55:dialogue?.66:1)
          const start=left+side*(column+20)+column*indent
          const bold=heading
          ctx.font=packetFont(bold,12)
          if(index&&!(dialogue||direction))data.push({line,text:'',x:start,width:0,bold})
          for(const text of wrapPacketText(ctx,(heading&&line.number?line.number+'  ':'')+line.text,measure)){
            const width=ctx.measureText(text).width
            const x=line.type==='Transition'?right-width:line.type==='Centered'?(left+right-width)/2:start
            data.push({line,text,x,width,bold})
          }
        }
        return data
      })
      const first=row.parts[0][0],space=['Dialogue','Parenthetical'].includes(first.type)?0:8
      const keep=['Character','Scene Heading'].includes(first.type)?step*2:0
      if(y+space+keep>maxY)newPage()
      else if(y>67)y+=space
      for(let i=0;i<Math.max(...runs.map(r=>r.length));i++){
        if(y>maxY)newPage()
        for(const run of runs){
          const entry=run[i];if(!entry?.text)continue
          const {text,x,width,bold,line}=entry
          page!.lines.push({x,y,text,size:12,bold,width,marked:!!line.speaker&&part.selectedRoles.has(line.speaker)})
        }
        y+=step
      }
    }
  }
  return pages
}
function fontRule(){
  return [400,700].map(weight=>'@font-face{font-family:"Noto Sans Bengali";font-weight:'+weight+';src:url('+JSON.stringify(new URL('/type/noto-sans-bengali-'+(weight===700?'bold':'regular')+'.ttf',location.origin).href)+') format("truetype")}').join('')
}
export async function printMaterial(win:Window,materials:Material[]){
  const pages:PacketPage[]=[]
  for(const material of materials)pages.push(...await packetPages(material))
  await printPacketPages(win,pages,materials.length===1?materials[0].name:'Actor packets')
}
export async function printPacketPages(win:Window,pages:PacketPage[],title:string){
  const d=win.document
  d.title=title
  const css=d.createElement('style')
  css.textContent=fontRule()+'*{box-sizing:border-box}body{margin:0;background:#dae1d9}article{background:white;position:relative;margin:16px auto;break-after:page;overflow:hidden}article:last-child{break-after:auto}span{white-space:pre;position:absolute;line-height:1.24;print-color-adjust:exact;-webkit-print-color-adjust:exact}@page{margin:0;size:letter}@page a4{size:A4;margin:0}.a4{page:a4}@page landscape{size:A4 landscape;margin:0}.landscape{page:landscape}@page letter-landscape{size:letter landscape;margin:0}.letter-landscape{page:letter-landscape}@media print{article{margin:0}}'
  d.head.appendChild(css);d.body.replaceChildren()
  for(const page of pages){
    const el=d.createElement('article');el.lang=page.language;el.className=page.width>page.height?(page.width===792?'letter-landscape':'landscape'):page.width===595?'a4':'';el.style.width=page.width+'pt';el.style.height=page.height+'pt'
    for(const line of page.lines){
      const span=d.createElement('span');span.textContent=line.text
      Object.assign(span.style,{left:line.x+'pt',top:(line.y-line.size)+'pt',fontFamily:line.font||(line.header?headerFont:bodyFont),fontSize:line.size+'pt',fontWeight:line.bold?'bold':'normal',background:line.marked?paint:'transparent',color:line.color||(line.header?'#49604f':'#141b15'),direction:line.rtl?'rtl':undefined})
      el.appendChild(span)
    }
    d.body.appendChild(el)
  }
  if(d.fonts){await Promise.all([d.fonts.load('12px "Noto Sans Bengali"','বাংলা'),d.fonts.load('bold 12px "Noto Sans Bengali"','বাংলা')]);await d.fonts.ready}
  win.focus();win.print()
}
const ascii=(value:string)=>strToU8(value,true)
const literal=(value:string)=>'('+value.replace(/[()\\]/g,'\\$&')+')'
function unicode(value:string){let out='FEFF';for(let i=0;i<value.length;i++)out+=value.charCodeAt(i).toString(16).padStart(4,'0');return '<'+out+'>'}
async function imageOf(page:PacketPage){
  const canvas=document.createElement('canvas'),scale=2.5
  canvas.width=Math.ceil(page.width*scale);canvas.height=Math.ceil(page.height*scale)
  const ctx=canvas.getContext('2d')!
  ctx.scale(scale,scale);ctx.fillStyle='white';ctx.fillRect(0,0,page.width,page.height)
  for(const line of page.lines){
    if(line.marked){ctx.fillStyle=paint;ctx.fillRect(line.x-2,line.y-line.size,line.width+4,line.size+4)}
    ctx.fillStyle=line.color||(line.header?'#49604f':'#141b15');ctx.direction=line.rtl?'rtl':'ltr';ctx.textAlign='left';ctx.font=packetFont(line.bold,line.size,line.header,line.font);ctx.fillText(line.text,line.x,line.y)
  }
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(data=>data?resolve(data):reject(new Error('The browser could not render a PDF page.')),'image/jpeg',.93))
  const result={bytes:new Uint8Array(await blob.arrayBuffer()),w:canvas.width,h:canvas.height}
  canvas.width=canvas.height=1
  return result
}
export async function pdfPacket(material:Material){
  return encodePacketPDF(await packetPages(material))
}
export async function encodePacketPDF(pages:PacketPage[]){
  let length=0
  const chunks:Uint8Array[]=[],offsets:number[]=[0]
  const put=(v:string|Uint8Array)=>{const bytes=typeof v==='string'?ascii(v):v;chunks.push(bytes);length+=bytes.length}
  const object=(n:number,body:string|Uint8Array,dict?:string)=>{offsets[n]=length;put(n+' 0 obj\n');if(typeof body==='string')put(body);else{put('<< /Length '+body.length+' '+(dict||'')+' >>\nstream\n');put(body);put('\nendstream')}put('\nendobj\n')}
  put('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n')
  object(1,'<< /Type /Catalog /Pages 2 0 R >>')
  const pageIds:number[]=[]
  const fonts=['Courier','Courier-Bold','Helvetica','Helvetica-Bold']
  fonts.forEach((name,i)=>object(i+3,'<< /Type /Font /Subtype /Type1 /BaseFont /'+name+' >>'))
  let id=7
  for(const page of pages){
    const pageId=id++,content=id++,complex=page.lines.some(l=>/[^\x20-\x7e]/.test(l.text)),imageId=complex?id++:0
    pageIds.push(pageId)
    const commands:string[]=[]
    if(complex){
      const {bytes,w,h}=await imageOf(page)
      object(imageId,bytes,'/Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode')
      commands.push('q '+page.width+' 0 0 '+page.height+' 0 0 cm /Im Do Q')
    }
    for(const line of page.lines){
      const x=points(line.x),y=points(page.height-line.y),font=(line.header?3:1)+(line.bold?1:0)
      if(!complex&&line.marked)commands.push('q 1 .94 .58 rg '+points(x-2)+' '+points(y-3)+' '+points(line.width+4)+' '+(line.size+4)+' re f Q')
      const rgb=line.color&&/^#[0-9a-f]{6}$/i.test(line.color)?[1,3,5].map(i=>points(parseInt(line.color!.slice(i,i+2),16)/255)).join(' '):line.header?'.27 .36 .29':'0 0 0'
      const prefix='BT /F'+font+' '+line.size+' Tf '+(complex?'3 Tr ':'0 Tr ') +rgb+' rg 1 0 0 1 '+x+' '+y+' Tm '
      // ActualText preserves the shaped, searchable Unicode passage in readers and assistive technology.
      commands.push(prefix+(complex?'/Span << /ActualText '+unicode(line.text)+' >> BDC (x) Tj EMC':literal(line.text)+' Tj')+' ET')
    }
    object(content,ascii(commands.join('\n')))
    object(pageId,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+page.width+' '+page.height+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> '+(imageId?'/XObject << /Im '+imageId+' 0 R >>':'')+' >> /Contents '+content+' 0 R >>')
  }
  object(2,'<< /Type /Pages /Kids ['+pageIds.map(n=>n+' 0 R').join(' ')+'] /Count '+pageIds.length+' >>')
  const start=length
  put('xref\n0 '+id+'\n0000000000 65535 f \n');for(let i=1;i<id;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
  put('trailer\n<< /Size '+id+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
  const result=new Uint8Array(length);let offset=0
  for(const part of chunks){result.set(part,offset);offset+=part.length}
  return result
}
export async function packagePDFs(materials:Material[],progress:(n:number)=>void){
  if(!materials.length)throw new Error('The selection contains no script pages.')
  const files:Record<string,Uint8Array>={},used=new Set<string>()
  for(const [i,material] of materials.entries()){
    progress(i+1)
    const base=exportName(material.name,'pdf').slice(0,-4);let name=base+'.pdf',n=2
    while(used.has(name.toLowerCase()))name=base+' ('+(n++)+').pdf'
    used.add(name.toLowerCase());files[name]=await pdfPacket(material)
  }
  const keys=Object.keys(files)
  return keys.length===1?{name:keys[0],bytes:files[keys[0]],mime:'application/pdf'}:{name:'Actor packets.zip',bytes:zipSync(files,{level:1}),mime:'application/zip'}
}
