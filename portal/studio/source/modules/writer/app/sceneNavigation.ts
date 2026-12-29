export function clearScreenplayAlignment(canvas:HTMLElement|null|undefined){
  if(!canvas)return
  canvas.style.removeProperty('--scene-jump-tail')
  delete canvas.dataset.sceneJumpTail
}

/** Align one paragraph inside this screenplay pane without scrolling adjacent panes.
 * The final scene may need extra room below the last page to reach the top. */
export function alignScreenplayBlock(canvas:HTMLElement|null|undefined,blockId:string){
  if(!canvas||!blockId)return
  const block=canvas.querySelector<HTMLElement>('[data-block-row="'+CSS.escape(blockId)+'"]')
  if(!block)return
  clearScreenplayAlignment(canvas)
  const position=Math.max(0,canvas.scrollTop+block.getBoundingClientRect().top-canvas.getBoundingClientRect().top-canvas.clientTop-8)
  const extra=Math.ceil(position+canvas.clientHeight-canvas.scrollHeight)
  if(extra>0){canvas.dataset.sceneJumpTail='true';canvas.style.setProperty('--scene-jump-tail',extra+'px')}
  canvas.scrollTop=position
}
