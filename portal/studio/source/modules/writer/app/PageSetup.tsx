'use client'
import {pageGeometry,defaultMargins} from './pageGeometry'
import type * as Y from 'yjs'
import { orderedBlocks, editorOrigin } from './model'
export type PageAnchor = Record<string,number>
export function PageSetup({doc,activeId,readOnly,lock}: {doc:Y.Doc;activeId:string;readOnly:boolean;lock:()=>void}) {
  const meta = doc.getMap('meta'), block = orderedBlocks(doc).find(b=>b.get('id')===activeId)
  const locked = Boolean(meta.get('lockedPages'))
  return <div className="style-editor page-settings">
    <label>Paper size<select value={String(meta.get('paperSize') || 'Letter')} disabled={readOnly || locked} onChange={e=>meta.set('paperSize',e.target.value)}>
      <option value="Letter">US Letter · 8.5 × 11 in</option><option value="A4">A4 · 210 × 297 mm</option></select></label>
    <fieldset><legend>Page margins (inches)</legend><div className="page-margin-grid">{(Object.keys(defaultMargins) as (keyof typeof defaultMargins)[]).map(side=><label key={side}>{side[0].toUpperCase()+side.slice(1)}<select aria-label={side+' margin in inches'} value={pageGeometry(doc)[side]} disabled={readOnly||locked} onChange={e=>meta.set('margin-'+side,Number(e.target.value))}>{[...new Set([.25,.5,.75,defaultMargins[side],1,1.25,1.5,1.75,2,2.25,2.5,pageGeometry(doc)[side]])].sort((a,b)=>a-b).map(v=><option key={v} value={v}>{v}″</option>)}</select></label>)}</div></fieldset>
    <label>Line spacing<select value={pageGeometry(doc).spacing} disabled={readOnly||locked} onChange={e=>meta.set('scriptSpacing',Number(e.target.value))}>{[1,1.18,1.25,1.5,2].map(n=><option key={n} value={n}>{n===1.18?'Screenplay default':n+' ×'}</option>)}</select></label>
    <label className="page-check"><input type="checkbox" checked={pageGeometry(doc).numbered} disabled={readOnly} onChange={e=>meta.set('pageNumbers',e.target.checked)}/>Show page numbers</label>
    <label>Page header<input value={String(meta.get('pageHeader')||'')} maxLength={90} disabled={readOnly} onChange={e=>meta.set('pageHeader',e.target.value)}/></label>
    <label>Page footer<input value={String(meta.get('pageFooter')||'')} maxLength={90} disabled={readOnly} onChange={e=>meta.set('pageFooter',e.target.value)}/></label>
    <label className="page-check"><input type="checkbox" checked={meta.get('includeTitlePage')!==false} disabled={readOnly} onChange={e=>meta.set('includeTitlePage',e.target.checked)}/>Include title page in PDF and print</label>
    <label className="page-check"><input type="checkbox" checked={meta.get('firstPageNumber')!==false} disabled={readOnly||!pageGeometry(doc).numbered} onChange={e=>meta.set('firstPageNumber',e.target.checked)}/>Number the first script page</label>
    {block && <label className="page-check"><input type="checkbox" checked={!!block.get('pageBreak')} disabled={readOnly || !!block.get('dualGroup')} onChange={e=>doc.transact(()=>block.set('pageBreak',e.target.checked),editorOrigin)}/>Start current paragraph on a new page</label>}
    <div><h3>Production page numbers</h3><p>{locked ? 'Issued pages keep their numbers. Overflow pages receive letter suffixes.' : 'Lock the current page numbers before circulating a shooting draft.'}</p>
      <button className="line-btn" disabled={readOnly} onClick={()=>locked ? meta.delete('lockedPages') : lock()}>{locked ? 'Unlock page numbers' : 'Lock current pages'}</button></div>
  </div>
}
export function pageSuffix(n: number) {
  let value = ''
  for (let i=n;i>0;i=Math.floor((i-1)/26)) value = String.fromCharCode(65 + (i-1)%26) + value
  return value
}
