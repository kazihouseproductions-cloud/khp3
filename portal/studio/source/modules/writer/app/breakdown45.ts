import {zipSync,strToU8} from 'fflate'
export async function word45(root:HTMLElement){
 const files={},relations=[]
 const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 let body='',id=0
 for(const page of root.querySelectorAll('article')){
 if(body)body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
 for(const el of page.querySelectorAll('h2,b,p,pre,img')){
 if(el instanceof HTMLImageElement){
 await el.decode()
 const cv=document.createElement('canvas'),ctx=cv.getContext('2d')!
 cv.width=Math.min(960,el.naturalWidth);cv.height=Math.round(cv.width*el.naturalHeight/el.naturalWidth)
 if(page.classList.contains('mono'))ctx.filter='grayscale(1)'
 ctx.drawImage(el,0,0,cv.width,cv.height)
 const key='image'+(++id),src='media/'+key+'.png',w=Math.round(el.width*9525),h=Math.round(el.height*9525)
 files['word/'+src]=new Uint8Array(await (await new Promise<Blob>(ok=>cv.toBlob(ok))).arrayBuffer())
 relations.push('<Relationship Id="'+key+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="'+src+'"/>')
 body+='<w:p><w:r><w:drawing><wp:inline><wp:extent cx="'+w+'" cy="'+h+'"/><wp:docPr id="'+id+'" name="'+key+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="'+key+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+key+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+w+'" cy="'+h+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
 }else body+='<w:p><w:r><w:rPr>'+(el.matches('h2,b')?'<w:b/>':'')+(el.matches('h2')?'<w:sz w:val="30"/>':'')+'</w:rPr><w:t xml:space="preserve">'+escape(el.textContent||'').replaceAll('\n','</w:t><w:br/><w:t xml:space="preserve">')+'</w:t></w:r></w:p>'
 }}
 const rel=s=>strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+s+'</Relationships>')
 files['_rels/.rels']=rel('<Relationship Id="doc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>')
 files['word/_rels/document.xml.rels']=rel(relations.join(''))
 files['[Content_Types].xml']=strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
 files['word/document.xml']=strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([zipSync(files)]));a.download='Breakdown.docx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
