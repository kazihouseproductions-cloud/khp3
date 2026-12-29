import {zipSync,strToU8} from 'fflate'
const esc=v=>String(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function workbook40(rows){
 const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
 const links=(type,target)=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+office+'/'+type+'" Target="'+target+'"/></Relationships>'
 const parts={
 '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':links('officeDocument','xl/workbook.xml'),
 'xl/workbook.xml':'<workbook xmlns="'+main+'" xmlns:r="'+office+'"><sheets><sheet name="Shots" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':links('worksheet','worksheets/sheet1.xml'),
 'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+rows[0].map((v,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(i<4?14:34)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" '+(typeof v==='number'?'t="n"><v>'+v+'</v>':'t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is>')+'</c>').join('')+'</row>').join('')+'</sheetData></worksheet>'
 }
 return zipSync(Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,strToU8(v)])))
}
export function downloadSheet(rows){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([workbook40(rows)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
 a.download='Shot list.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
