import type * as Y from 'yjs'
import {screenplayLayout} from './sceneLayout'
import {beatText} from './beatSheet'
import {replaceSharedText} from './treatments'

export function BeatSheetDocument({doc,readOnly}:{doc:Y.Doc;readOnly:boolean}){
  const scenes=screenplayLayout(doc).scenes
  return <div className="td-scroll"><article className="td-paper td-beat-sheet">
    <h2>Beat sheet</h2>
    {scenes.length===0&&<p>Add a scene heading to the screenplay to start the beat sheet.</p>}
    <ol>{scenes.map((scene,index)=>{
      const number=scene.number||String(index+1)
      const text=beatText(doc,scene.id),value=text.toString()
      return <li key={scene.id} data-beat-scene={scene.id}>
        <span className="td-beat-number">{number}.</span>
        <div><div className="td-beat-heading"><input aria-label={'Beat sheet heading for scene '+number} readOnly={readOnly} placeholder={scene.heading||'Untitled scene'} value={String(doc.getMap('beatSheetHeadings').get(scene.id)||'')} onChange={e=>doc.getMap('beatSheetHeadings').set(scene.id,e.target.value)}/></div>
          <div className="td-beat-input" data-value={value+' '}>
            <textarea rows={1} aria-label={'Beat for scene '+number} placeholder={readOnly?'':'Write a beat…'} value={value} readOnly={readOnly}
              onChange={event=>{if(!readOnly)replaceSharedText(text,event.currentTarget.value)}}/>
          </div>
        </div>
      </li>
    })}</ol>
  </article></div>
}
