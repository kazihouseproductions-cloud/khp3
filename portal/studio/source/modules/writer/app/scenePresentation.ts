import {parseSceneHeading} from './catalog'

export function sceneCardHeading(heading:string) {
  const parts=parseSceneHeading(heading)
  const prefix=parts.prefix==='I/E.'?'INT./EXT.':parts.prefix==='E/I.'?'EXT./INT.':parts.prefix
  const location=parts.location
  return {prefix,location,title:[prefix,location||'UNTITLED SCENE'].filter(Boolean).join(' '),time:[parts.time,parts.season].filter(Boolean).join(' · ')}
}

export function pageLength(pages:number) {
  const eighths=Math.max(1,Math.round(pages*8)),whole=Math.floor(eighths/8),fraction=eighths%8
  const length=[whole?String(whole):'',fraction?fraction+'/8':''].filter(Boolean).join(' ')
  return length+(eighths<=8?' page':' pages')
}
