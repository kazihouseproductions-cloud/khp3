import type * as Y from 'yjs'

// A named shared text lets two writers enter the first beat concurrently.
// Script headings own stable IDs across scene moves, renumbering and restores.
export const beatSheetDocumentId='@screenplay/beat-sheet'
export const beatText=(doc:Y.Doc,sceneId:string)=>doc.getText('beatSheet/'+sceneId)
