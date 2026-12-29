import * as Y from 'yjs'
import {editorOrigin} from './model'
import {addReference,referencesOf} from './treatments'

export function referenceAddress(input:string){
  let url:URL
  try{url=new URL(input.trim())}catch{return null}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return null
  const address=url.href
  if(url.origin==='https://docs.google.com'){
    const published=url.pathname.match(/^\/document\/(?:u\/\d+\/)?d\/e\/([A-Za-z0-9_-]+)\/pub\/?$/)
    const shared=url.pathname.match(/^\/document\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/(?:edit|preview|view|copy|mobilebasic))?\/?$/)
    if(published)return {address,embed:'https://docs.google.com/document/d/e/'+published[1]+'/pub?embedded=true',name:'Google document'}
    if(shared&&shared[1]!=='e'){
      const preview=new URL('https://docs.google.com/document/d/'+shared[1]+'/preview')
      const resourceKey=url.searchParams.get('resourcekey');if(resourceKey)preview.searchParams.set('resourcekey',resourceKey)
      return {address,embed:preview.href,name:'Google document'}
    }
  }
  if(url.origin==='https://docs.google.com'){
    const presentation=url.pathname.match(/^\/(presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/[^/]*)?\/?$/)
    if(presentation)return {address,embed:'https://docs.google.com/'+presentation[1]+'/d/'+presentation[2]+'/preview',name:presentation[1]==='presentation'?'Google presentation':'Google spreadsheet'}
  }
  const youtube=url.origin==='https://youtu.be'?url.pathname.slice(1):['https://www.youtube.com','https://youtube.com','https://www.youtube-nocookie.com'].includes(url.origin)?(url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:embed|shorts)\/([\w-]+)\/?$/)?.[1]):''
  if(youtube&&/^[\w-]{11}$/.test(youtube))return {address,embed:'https://www.youtube-nocookie.com/embed/'+youtube,name:'YouTube video'}
  if(['https://vimeo.com','https://www.vimeo.com','https://player.vimeo.com'].includes(url.origin)){
    const video=url.pathname.match(/^\/(?:video\/)?(\d+)\/?$/)
    if(video)return {address,embed:'https://player.vimeo.com/video/'+video[1],name:'Vimeo video'}
  }
  return {address,embed:'',name:url.hostname}
}
export function addReferenceLinks(doc:Y.Doc,raw:string,title:string){
  const values=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  if(!values.length)throw Error('Enter a web address.')
  const links=values.map(value=>{const link=referenceAddress(value);if(!link)throw Error('Enter a full http or https link on each line.');return link})
  const ids:string[]=[]
  doc.transact(()=>{for(const link of links){
    const id=addReference(doc,links.length===1&&title.trim()?title.trim():link.name)
    const row=referencesOf(doc).get(id)!
    row.set('kind',link.name==='Google document'?'google':'link');row.set('url',link.address);ids.push(id)
  }},editorOrigin)
  return ids
}
