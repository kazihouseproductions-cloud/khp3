import { strFromU8, unzipSync } from 'fflate'
import { appendRun, emptyParagraph, validAlignment, fromHTML, plainDocument, paragraphText, type DocumentContent, type List, type ListStyle } from './documentRichText'

const descendants = (node:Document|Element, tag:string) => Array.from(node.getElementsByTagNameNS('*',tag))
const attr = (node:Element|undefined, key:string) => node?.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main',key) || node?.getAttribute('w:'+key)
function docxContent(bytes:Uint8Array, onParagraph?:(element:Element,paragraphs:DocumentContent)=>void):DocumentContent {
  const wanted=new Set(['word/document.xml','word/numbering.xml'])
  const zip=unzipSync(bytes,{filter:entry=>{
    if(!wanted.has(entry.name))return false
    if(entry.originalSize>24*1024*1024)throw Error('This document is too large to import.')
    return true
  }})
  const xml=(name:string)=>{
    const data=zip[name]
    if(!data)return undefined
    const parsed=new DOMParser().parseFromString(strFromU8(data),'application/xml')
    if(descendants(parsed,'parsererror').length)throw Error('The Word document could not be read.')
    return parsed
  }
  const document=xml('word/document.xml'), numbering=xml('word/numbering.xml')
  if(!document)throw Error('Select a Word .docx, HTML or text file.')
  const formats=new Map<string,Map<string,ListStyle>>(), numbers=new Map<string,string>()
  if(numbering){
    for(const definition of descendants(numbering,'abstractNum')){
      const levels=new Map<string,ListStyle>()
      for(const level of descendants(definition,'lvl')){
        const format=attr(descendants(level,'numFmt')[0],'val')
        levels.set(attr(level,'ilvl')||'0',format==='bullet'?'bullet':format==='lowerLetter'?'lowerAlpha':format==='upperLetter'?'alpha':format==='lowerRoman'?'roman':format==='upperRoman'?'upperRoman':'decimal')
      }
      formats.set(attr(definition,'abstractNumId')||'',levels)
    }
    for(const instance of descendants(numbering,'num'))numbers.set(attr(instance,'numId')||'',attr(descendants(instance,'abstractNumId')[0],'val')||'')
  }
  const rows:DocumentContent=[]
  for(const p of descendants(document,'p')){
    const start=rows.length
    const num=descendants(p,'numPr')[0]
    let list:List|undefined
    if(num){
      const level=attr(descendants(num,'ilvl')[0],'val')||'0', numId=attr(descendants(num,'numId')[0],'val')||'0'
      if(numId!=='0')list={kind:formats.get(numbers.get(numId)||'')?.get(level)||'decimal',depth:Math.max(0,Math.min(8,Number(level)||0))}
    }
    const align=validAlignment(attr(descendants(p,'jc')[0],'val'))
    let row={...emptyParagraph(),list,align};rows.push(row)
    for(const run of descendants(p,'r')){
      const props=descendants(run,'rPr')[0], marks:Record<string,boolean|string|number>={}
      if(props){
        const enabled=(tag:string)=>{const el=descendants(props,tag)[0];return !!el && !['false','0','off'].includes(attr(el,'val')||'')}
        if(enabled('b'))marks.bold=true
        if(enabled('i'))marks.italic=true
        if(enabled('u')&&attr(descendants(props,'u')[0],'val')!=='none')marks.underline=true
        const script=attr(descendants(props,'vertAlign')[0],'val')
        if(script==='superscript' || script==='subscript')marks.script=script.slice(0,3)
        const halfPoints=Number(attr(descendants(props,'sz')[0],'val'))
        if(halfPoints)marks.size=Math.max(8,Math.min(96,Math.round(halfPoints*2/3)))
      }
      for(const child of Array.from(run.children)){
        if(child.localName==='t')appendRun(row.runs,child.textContent||'',marks)
        if(child.localName==='tab')appendRun(row.runs,'\t',marks)
        if(child.localName==='br' || child.localName==='cr'){row={...emptyParagraph(),list,align};rows.push(row)}
      }
    }
    if(onParagraph)onParagraph(p,rows.slice(start))
  }
  return rows.length?rows:[emptyParagraph()]
}
// Retain screenplay layout boundaries when matching a translated Word draft.
export async function readWordSections(file:File){
  const sections:{text:string;left:number;right:number;style:string;tableRow?:Element}[]=[]
  docxContent(new Uint8Array(await file.arrayBuffer()),(element,paragraphs)=>{
    const indent=descendants(element,'ind')[0],style=attr(descendants(element,'pStyle')[0],'val')||''
    let tableRow:Element|undefined
    for(let parent=element.parentElement;parent;parent=parent.parentElement){if(parent.localName==='tr'){tableRow=parent;break}}
    const left=Number(attr(indent,'left')||attr(indent,'start')||0),right=Number(attr(indent,'right')||attr(indent,'end')||0)
    for(const row of paragraphs){const text=paragraphText(row).trim();if(text)sections.push({text,left,right,style,tableRow})}
  })
  return sections
}
export async function importReference(file:File) {
  const ext=file.name.split('.').at(-1)?.toLowerCase()
  if(ext==='docx')return docxContent(new Uint8Array(await file.arrayBuffer()))
  if(ext==='html'||ext==='htm')return fromHTML(await file.text())
  if(ext==='txt'||ext==='md'||file.type==='text/plain')return plainDocument(await file.text())
  throw Error('Choose a .docx, .html, .md or .txt document.')
}
