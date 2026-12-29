import type * as Y from 'yjs'

export function inspectBoardArtwork(doc:Y.Doc,imageId:string,sceneId?:string,source?:Element|null){
  return !(source||window).dispatchEvent(new CustomEvent('cutroom-inspect-artwork',{bubbles:true,cancelable:true,detail:{doc,imageId,sceneId}}))
}
