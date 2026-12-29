import type * as Y from 'yjs'
import {screenplayLayout} from './sceneLayout'
import {findSummaryDocument,matchSummarySection,summarySections} from './summaryDocuments'

export function sceneDisplayName(doc:Y.Doc,id:string){
 const mode=doc.getMap<string>('sceneNaming').get('source')||'manual'
 if(mode==='location')return ''
 if(mode==='manual')return String(doc.getMap('sceneTitles').get(id)||'')
 if(mode==='beat')return String(doc.getMap('beatSheetHeadings').get(id)||'')
 const source=findSummaryDocument(doc,mode),scenes=screenplayLayout(doc).scenes,i=scenes.findIndex(s=>s.id===id)
 if(!source||i<0)return ''
 const sections=summarySections(source)
 return (matchSummarySection(sections,scenes[i],i+1,scenes.length===1)||sections[i])?.title||''
}
export function beatNotes(doc:Y.Doc,id:string){
 const notes=doc.getMap('sceneCardInfo'),parts=[String(notes.get(id)||'')]
 for(const b of doc.getArray<Y.Map<unknown>>('beats').toArray())if(b.get('sceneId')===id)parts.push(String(notes.get(String(b.get('id')))||b.get('description')||''))
 return [...new Set(parts.map(s=>s.trim()).filter(Boolean))].join('\n')
}
