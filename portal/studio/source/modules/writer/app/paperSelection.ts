export function domIndex(root: HTMLElement, node: Node, offset: number) {
  const range = document.createRange()
  range.selectNodeContents(root)
  range.setEnd(node, offset)
  return range.toString().length
}
export function domPoint(root: HTMLElement, at: number): [Node, number] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node: Node | null, last: Node = root
  while ((node = walker.nextNode())) {
    const length = node.textContent?.length ?? 0
    if (at <= length) return [node, Math.max(0, at)]
    at -= length; last = node
  }
  return [last, last === root ? 0 : last.textContent!.length]
}

export const blockField=(node:Node|null)=>(node?.nodeType===1 ? node as Element : node?.parentElement)?.closest<HTMLElement>('[data-block]') || null

// Native selections may end in the whitespace between screenplay elements or pages.
export function paperRange(root:HTMLElement,range:Range) {
  if(!root.contains(range.startContainer) || !root.contains(range.endContainer))return null
  let a=blockField(range.startContainer), b=blockField(range.endContainer)
  if(!a || !b){
    const fields=Array.from(root.querySelectorAll<HTMLElement>('[data-block]')).filter(el=>range.intersectsNode(el))
    a ||= fields[0]; b ||= fields.at(-1) || null
  }
  if(!a || !b)return null
  return {a,b,start:a.contains(range.startContainer)?domIndex(a,range.startContainer,range.startOffset):0,
    end:b.contains(range.endContainer)?domIndex(b,range.endContainer,range.endOffset):(b.textContent?.length||0)}
}

export function inkRect(el:HTMLElement,start:number,end:number){
  const range=document.createRange()
  range.setStart(...domPoint(el,start));range.setEnd(...domPoint(el,end))
  return Array.from(range.getClientRects()).filter(r=>r.height>0 && r.width>0)
}
