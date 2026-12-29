import type {TouchEvent as ReactTouchEvent} from 'react'

export function cardControl(target:EventTarget|null) {
  if(!(target instanceof Element))return false
  if(target.closest('input,textarea,button,[role=button],a,select,summary,label,[contenteditable=true],.sc-pages,.sc-summary,.sc-asset-preview'))return true
  const fields=target.closest<HTMLElement>('.sc-fields')
  return !!fields&&fields.scrollHeight>fields.clientHeight+1
}
type TouchDrag={event:ReactTouchEvent<HTMLElement>;root:HTMLElement;id:string;start:()=>void;over:(id:string)=>void;drop:(id:string)=>void;end:()=>void}
export function touchCardDrag({event,root,id,start,over,drop,end}:TouchDrag) {
  if(event.touches.length!==1||cardControl(event.target))return
  const origin=event.touches[0]
  let dragging=false,target=''
  const hold=setTimeout(()=>{dragging=true;start()},270)
  function cleanup(){clearTimeout(hold);document.removeEventListener('touchmove',move,true);document.removeEventListener('touchend',finish,true);document.removeEventListener('touchcancel',cancel,true);window.removeEventListener('blur',cancel)}
  function cancel(){cleanup();if(dragging){dragging=false;end()}}
  function hit(x:number,y:number){
    const el=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-card-id]')
    return el&&root.contains(el)?el.dataset.cardId||'':''
  }
  function move(e:TouchEvent){
    if(e.touches.length!==1){cancel();return}
    const touch=e.touches[0]
    if(touch.identifier!==origin.identifier){cancel();return}
    if(!dragging){if(Math.hypot(touch.clientX-origin.clientX,touch.clientY-origin.clientY)>7)cancel();return}
    e.preventDefault();const next=hit(touch.clientX,touch.clientY);if(next!==target){target=next;over(next)}
  }
  function finish(e:TouchEvent){
    const touch=Array.from(e.changedTouches).find(t=>t.identifier===origin.identifier)
    if(!touch)return
    cleanup()
    if(!dragging)return
    e.preventDefault();const next=hit(touch.clientX,touch.clientY);if(next&&next!==id)drop(next);dragging=false;end()
  }
  document.addEventListener('touchmove',move,{capture:true,passive:false});document.addEventListener('touchend',finish,{capture:true,passive:false});document.addEventListener('touchcancel',cancel,true);window.addEventListener('blur',cancel)
  return cancel
}
