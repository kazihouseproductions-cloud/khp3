'use client'
import {useEffect,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {BookOpen,FileText,GripVertical,Link2,PanelTopOpen,Unlink,X} from 'lucide-react'
import {clipPresentation,clipOwners,clipsOf,documentBoardKey,itemClips,linkClip,materializeClip,unlinkClip,type ClipSelection} from './documentReferenceClips'
import {DocumentPDF} from './documentPDF'
import {DocumentClipThumbnail} from './DocumentClipThumbnail'
import {addReferenceLinks,referenceAddress} from './documentLinks'
import {referencesOf,treatmentsOf,fieldText,orderedTreatmentRows} from './treatments'
import {suggestedItems,itemSearchKey} from './itemHashtags'
import {messageAssetKey} from './messageReferenceData'
import {boardDragType,readBoardDrag,writeBoardDrag} from './projectBoardDrag'
import {nextBoardSlot,placements,receiveBoardLink} from './projectBoard'
import {visualInventory} from './visualAssets'
import './documentReferenceAssets.css'

function useReferences(doc:Y.Doc){
  const [,refresh]=useState(0)
  useEffect(()=>{const change=()=>refresh(n=>n+1);doc.on('update',change);return()=>{doc.off('update',change)}},[doc])
}
function pageLabel(a?:number,b?:number){return a?'Page '+a+(b&&b>a?'–'+b:''):''}
type PreviewProps={doc:Y.Doc;id:string;readOnly?:boolean}
export function ClipPreview(props:PreviewProps){return <ClipPreviewFace key={props.doc.guid+props.id} {...props}/>}
function ClipPreviewFace({doc,id,readOnly=true}:PreviewProps){
  const value=clipPresentation(doc,id),[opened,show]=useState(false)
  if(!value)return <small>Reference unavailable</small>
  const {clip,title,text,source,sectionTitle,address,live}=value
  const detail=[pageLabel(clip.page,clip.endPage),clip.picture?'Picture':clip.region?'Region':'',sectionTitle].filter(Boolean).join(' · ')
  return <div className="document-clip-face">
    <div className="document-clip-label" data-board-control draggable={!readOnly} onDragStart={e=>{if(!readOnly)writeBoardDrag(e.dataTransfer,{key:documentBoardKey,imageId:id},doc)}}><FileText size={14} aria-hidden/><strong>{title}</strong></div>
    {detail&&<small>{detail}</small>}
    {source&&clip.kind==='pdf'&&!opened&&<DocumentClipThumbnail doc={doc} row={source} page={clip.page||1} region={clip.region} title={title}/>}
    {text&&<blockquote data-expanded={opened}>{opened?text:text.slice(0,360)}</blockquote>}
    {!live&&<small>{source?'Saved excerpt':'Source removed'}</small>}
    {source&&<div className="document-clip-actions"><button type="button" aria-expanded={opened} onClick={()=>show(!opened)}>{opened?'Close preview':'Preview'}</button>{address&&<a href={address.address} target="_blank" rel="noopener noreferrer">Open original ↗</a>}</div>}
    {opened&&source&&clip.kind==='pdf'&&<DocumentPDF doc={doc} row={source} title={title} compact initialPage={clip.page||1} initialRegion={clip.region}/>}
    {opened&&address?.embed&&<iframe loading="lazy" title={title} src={address.embed} sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="no-referrer"/>}
    {opened&&clip.kind==='link'&&!address?.embed&&address&&(address.address.startsWith('https://')?<iframe loading="lazy" title={title+' · website preview'} src={address.address} sandbox="allow-scripts" referrerPolicy="no-referrer"/>:<small>{new URL(address.address).hostname} · Opens in a new tab</small>)}
  </div>
}
export function ReferenceActions({doc,selection,readOnly}:{doc:Y.Doc;selection:ClipSelection;readOnly:boolean}){
  const [open,show]=useState(false),[query,search]=useState(''),[status,report]=useState(''),[linked,setLinked]=useState('')
  const current=useRef(selection);current.current=selection
  const signature=JSON.stringify(selection)
  useEffect(()=>{report('');search('');setLinked('')},[signature])
  if(readOnly)return null
  const term=itemSearchKey(query),matches=suggestedItems(doc).filter(row=>!term||itemSearchKey(row.name+' '+row.department).includes(term)).slice(0,12)
  const save=()=>materializeClip(doc,current.current)
  const link=(owner:string)=>{const id=save();if(id&&linkClip(doc,id,owner)){setLinked(id);report('Linked to '+(visualInventory(doc).items.get(owner)?.name||'item'));show(false)}}
  const summary=selection.region?(selection.picture?'Selected picture · ':'Selected region · ')+pageLabel(selection.page):selection.quote?'Selected text'+(selection.page?' · '+pageLabel(selection.page,selection.endPage):''):selection.page?pageLabel(selection.page):selection.section?'Document section':'Document'
  return <div className="document-reference-actions" data-board-control onDragOver={e=>{if(e.dataTransfer.types.includes(boardDragType))e.preventDefault()}} onDrop={e=>{
    const drag=readBoardDrag(e.dataTransfer,doc);if(drag&&visualInventory(doc).items.has(drag.key)){e.preventDefault();e.stopPropagation();link(drag.key)}
  }}>
    <div className="document-reference-tools"><button type="button" draggable onDragStart={e=>{const id=save();if(id)writeBoardDrag(e.dataTransfer,{key:documentBoardKey,imageId:id},doc)}} onClick={()=>show(!open)} title="Drag this reference to a moodboard or item, or choose an item" aria-expanded={open}><GripVertical size={12}/>{summary}<Link2 size={13}/></button>
    <button type="button" onClick={()=>{const imageId=save();if(!imageId)return;const at=nextBoardSlot(placements(doc).filter(c=>!c.folder));if(receiveBoardLink(doc,at,{key:documentBoardKey,imageId}))report('Added to the project moodboard.')}}><PanelTopOpen size={13}/>Add to board</button></div>
    {open&&<div className="document-item-picker"><input type="search" autoFocus aria-label="Find item to link" placeholder="#Find an item" value={query} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')show(false);if(e.key==='Enter'&&matches.length===1)link(messageAssetKey(doc,matches[0].id))}}/>
      {matches.map(item=><button type="button" key={item.id} onClick={()=>link(messageAssetKey(doc,item.id))}>{item.name}<small>{item.department}</small></button>)}{!matches.length&&<small>No matching items</small>}</div>}
    {status&&<small role="status">{status}</small>}
    {linked&&clipOwners(doc,linked).length>1&&<small>{clipOwners(doc,linked).length} linked items</small>}
  </div>
}
export function ItemDocumentReferences({doc,owner,readOnly}:{doc:Y.Doc;owner:string;readOnly:boolean}){
  useReferences(doc)
  const ids=itemClips(doc,owner),[open,show]=useState(false),[query,search]=useState(''),[error,report]=useState('')
  useEffect(()=>{show(false);search('');report('')},[doc,owner])
  const list=[...orderedTreatmentRows(referencesOf(doc)),...orderedTreatmentRows(treatmentsOf(doc))]
  const saved=[...clipsOf(doc).values()].filter(c=>c.page||c.field||c.section)
  const term=query.trim().toLowerCase(),url=referenceAddress(query)
  const add=(id:string)=>{if(linkClip(doc,id,owner)){report('');search('');show(false)}}
  return <section className="item-document-references" aria-label="Document and web references" onDragOver={e=>{if(!readOnly&&e.dataTransfer.types.includes(boardDragType))e.preventDefault()}} onDrop={e=>{const drag=readBoardDrag(e.dataTransfer,doc);if(!readOnly&&drag?.key===documentBoardKey&&drag.imageId){e.stopPropagation();e.preventDefault();add(drag.imageId)}}}>
    <header><span><BookOpen size={14}/>Links and documents {ids.length>0&&<span style={{color:"#ba4347"}}>✓</span>}</span>{!readOnly&&<button type="button" onClick={()=>show(!open)} aria-expanded={open} aria-label="Attach a document or link">{open?<X size={13}/>:'+'}</button>}</header>
    {open&&!readOnly&&<div className="document-item-picker"><input type="search" autoFocus aria-label="Choose a document reference" placeholder="Find a document or paste a URL" value={query} onChange={e=>search(e.target.value)}/>
      {url&&<button type="button" onClick={()=>{try{const existing=list.find(([,r])=>fieldText(r,'url')===url.address);const sourceId=existing?.[0]||addReferenceLinks(doc,url.address,'')[0];add(materializeClip(doc,{sourceId}))}catch(e){report(e instanceof Error?e.message:'Could not attach link.')}}}>Attach {url.name}</button>}
      {list.filter(([,r])=>fieldText(r,'title').toLowerCase().includes(term)).slice(0,20).map(([id,r])=><button type="button" key={id} onClick={()=>add(materializeClip(doc,{sourceId:id}))}>{fieldText(r,'title')||'Untitled document'}</button>)}
      {saved.map(c=>({c,view:clipPresentation(doc,c.id)})).filter(({view})=>view&&[view.title,view.text,view.sectionTitle].join(' ').toLowerCase().includes(term)).slice(0,15).map(({c,view})=><button type="button" key={c.id} onClick={()=>add(c.id)}>{view!.title}<small>{pageLabel(c.page)||view!.sectionTitle||view!.text.slice(0,40)}</small></button>)}
    </div>}
    {ids.map(id=><div className="item-document-card" key={id}><ClipPreview doc={doc} id={id} readOnly={readOnly}/>{!readOnly&&<button className="clip-unlink" type="button" aria-label={'Unlink '+(clipPresentation(doc,id)?.title||'reference')} onClick={()=>unlinkClip(doc,id,owner)}><Unlink size={13}/></button>}</div>)}
    {error&&<small role="alert">{error}</small>}
  </section>
}
