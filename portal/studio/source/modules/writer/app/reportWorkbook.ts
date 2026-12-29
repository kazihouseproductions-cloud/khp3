import {strToU8,zipSync} from 'fflate'

export type ReportCell=string|number
export type ReportTable={name:string;columns:string[];rows:ReportCell[][]}
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRel='http://schemas.openxmlformats.org/package/2006/relationships'
function xml(text:string){
  return text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!))
}
function column(index:number){
  let name=''
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name
  return name
}
function cellXml(cell:ReportCell,ref:string,heading:boolean){
  if(typeof cell==='number'&&Number.isFinite(cell))return '<c r="'+ref+'"><v>'+cell+'</v></c>'
  return '<c r="'+ref+'" s="'+(heading?1:2)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(String(cell))+'</t></is></c>'
}
function worksheet(table:ReportTable){
  const records=[table.columns,...table.rows],rows:string[]=[]
  for(const record of records){
    const parts=record.map(cell=>{
      if(typeof cell==='number'||cell.length<=32767)return [cell]
      // Split at code points so a long screenplay passage remains intact in Excel.
      return cell.match(/[\s\S]{1,16000}/gu)||['']
    })
    const count=Math.max(1,...parts.map(part=>part.length)),heading=rows.length===0
    for(let i=0;i<count;i++){
      const n=rows.length+1
      if(n>1048576)throw new Error('This report exceeds the Excel row limit. Select fewer episodes.')
      rows.push('<row r="'+n+'">'+parts.map((part,c)=>part[i]==null?'':cellXml(part[i],column(c)+n,heading)).join('')+'</row>')
    }
  }
  const cols=table.columns.map((name,i)=>{
    let width=name.length+3
    for(const row of table.rows.slice(0,400))width=Math.max(width,String(row[i]??'').length+2)
    return '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.max(12,Math.min(62,width))+'" customWidth="1"/>'
  }).join('')
  return xmlHeader+'<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+rows.join('')+'</sheetData><autoFilter ref="A1:'+column(table.columns.length-1)+rows.length+'"/></worksheet>'
}
export function buildReportWorkbook(tables:ReportTable[]){
  if(!tables.length)throw new Error('Select at least one report.')
  const files:Record<string,Uint8Array>={}
  const add=(path:string,body:string)=>{files[path]=strToU8(body)}
  const relation=(id:string,kind:string,target:string)=>'<Relationship Id="'+id+'" Type="'+rel+'/'+kind+'" Target="'+target+'"/>'
  const names=new Set<string>(),sheets:string[]=[],links:string[]=[],types:string[]=[]
  tables.forEach((table,i)=>{
    const base=table.name.replace(/[:\\/?*\[\]]/g,' ').replace(/^'+|'+$/g,'').trim().slice(0,31)||'Report'
    let name=base,suffix=2
    while(names.has(name.toLowerCase())){const tail=' '+suffix++;name=base.slice(0,31-tail.length)+tail}
    names.add(name.toLowerCase())
    const n=i+1,file='worksheets/sheet'+n+'.xml'
    add('xl/'+file,worksheet(table))
    sheets.push('<sheet name="'+xml(name)+'" sheetId="'+n+'" r:id="r'+n+'"/>')
    links.push(relation('r'+n,'worksheet',file));types.push('<Override PartName="/xl/'+file+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
  })
  add('xl/workbook.xml',xmlHeader+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+sheets.join('')+'</sheets></workbook>')
  add('_rels/.rels',xmlHeader+'<Relationships xmlns="'+packageRel+'">'+relation('r1','officeDocument','xl/workbook.xml')+'</Relationships>')
  add('xl/_rels/workbook.xml.rels',xmlHeader+'<Relationships xmlns="'+packageRel+'">'+links.join('')+relation('rStyle','styles','styles.xml')+'</Relationships>')
  add('xl/styles.xml',xmlHeader+'<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF345844"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
  add('[Content_Types].xml',xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+types.join('')+'</Types>')
  return zipSync(files,{level:5})
}
export function downloadReport(name:string,bytes:Uint8Array,mime:string){
  const blob=new Blob([new Uint8Array(bytes)],{type:mime}),url=URL.createObjectURL(blob),link=document.createElement('a')
  link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),60000)
}
