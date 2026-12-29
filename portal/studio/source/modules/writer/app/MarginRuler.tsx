import type * as Y from 'yjs'
import {pageGeometry} from './pageGeometry'
export function MarginRuler({doc,readOnly}:{doc:Y.Doc;readOnly:boolean}){
 const g=pageGeometry(doc),meta=doc.getMap('meta')
 return <div className="margin-ruler" aria-label="Page margins">{(['left','right'] as const).map(side=><label key={side}>{side} <output>{g[side].toFixed(2)}″</output><input aria-label={side+' page margin'} type="range" min=".25" max="2.5" step=".025" value={g[side]} disabled={readOnly||!!meta.get('lockedPages')} onChange={e=>meta.set('margin-'+side,Number(e.target.value))}/></label>)}</div>
}
