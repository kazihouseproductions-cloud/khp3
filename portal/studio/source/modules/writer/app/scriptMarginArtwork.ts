import type * as Y from 'yjs'
import {boundArtworkPassages} from './artworkBindings'
import {screenplayLayout} from './sceneLayout'
import {imagesByOwner,visualInventory} from './visualAssets'
import type {BoardImage} from './MoodBoard'

type Home={scene:string;block?:string;binding?:string;owner?:string}
export const marginArtworkAnchors=(doc:Y.Doc)=>doc.getMap<Home>('artMarginAnchors')

export function scriptMarginArtwork(doc:Y.Doc,onlyId?:string):BoardImage[]{
  const {scenes,sceneFor}=screenplayLayout(doc),sceneIds=new Set(scenes.map(s=>s.id))
  const inventory=visualInventory(doc),anchors=marginArtworkAnchors(doc),passages=boundArtworkPassages(doc)
  const pins=doc.getMap<string>('referencePins'),doodles=doc.getMap('pageDoodles')
  const shown=new Map<string,BoardImage>()
  const sources=imagesByOwner(doc)
  // Keep source order for automatic layout. A new alias in an earlier department
  // must not change the stacking order of several images sharing a margin.
  for(const aliases of [false,true]){
    for(const [key,refs] of sources){
      const asset=inventory.items.get(key)
      if(!asset)continue
      const pin=pins.get(key),defaultScene=pin&&asset.scenes.has(pin)?pin:scenes.find(s=>asset.scenes.has(s.id))?.id
      for(const ref of refs){
        if(!!ref.sourceOwner!==aliases||onlyId&&onlyId!==ref.id||doodles.has(ref.id))continue
        const home=anchors.get(ref.id)
        if(shown.has(ref.id)&&home?.owner!==key)continue
        const linked=passages.get(ref.id),hasHome=home&&sceneIds.has(home.scene)
        const passage=linked&&(hasHome?home.binding===linked.binding:!defaultScene)?linked:undefined
        const scene=(passage&&sceneFor.get(passage.blockId))||(hasHome?home.scene:defaultScene)
        if(!scene)continue
        const block=home?.block&&sceneFor.get(home.block)===scene?home.block:asset.uses.find(u=>u.sceneId===scene&&u.start!=null)?.blockId
        const owner=passage&&inventory.items.get(passage.owner)||asset
        shown.set(ref.id,{key:owner.key,scene,passage,anchor:passage?'artlink:'+ref.id:block||scene,name:owner.category==='Scene'?ref.name:owner.name,ref})
      }
    }
  }
  return [...shown.values()]
}

// Older projects can have a margin tile whose home is inferred from the first use of its owner.
// Save that home before adding a relationship that could change the first use.
export function existingMarginHome(doc:Y.Doc,id:string){
  if(marginArtworkAnchors(doc).has(id))return
  const tile=scriptMarginArtwork(doc,id)[0]
  if(tile)return {scene:tile.scene,block:tile.passage?.blockId||tile.anchor,owner:tile.key,...(tile.passage&&{binding:boundArtworkPassages(doc).get(id)?.binding})}
}
