import type * as Y from 'yjs'
import {shotLabel} from './coverageLedger'

export const shotTypes=[['Wide','W'],['Medium','M'],['Close-up','CU'],['Two-shot','2S'],['High angle','HI'],['Low angle','LO'],['Over the shoulder','OTS'],['POV','POV'],['Tracking','TRK'],['Handheld','HH']] as const
export function takeShotCode(take:Y.Map<unknown>){
  const key=JSON.stringify([take.get('sceneId'),take.get('language'),Number(shotLabel(take))])
  const setup=take.get('camera')??take.doc?.getMap<string>('shotSetups').get(key)
  return shotTypes.find(([name])=>name===setup)?.[1]||setup||''
}
