/** Keep each card beneath the shortest occupied column as text, images and the pane resize. */
export function observePackedGrid(grid:HTMLElement,gap:number,minCardWidth?:number){
  if(typeof ResizeObserver==='undefined')return
  const cards=Array.from(grid.children) as HTMLElement[]
  if(!cards.length)return
  let lastColumns=0,assigned:number[]=[]
  function pack(){
    if(!grid.clientWidth)return
    const columns=minCardWidth
      ?Math.min(cards.length,Math.max(1,Math.floor((grid.clientWidth+gap)/(minCardWidth+gap))))
      :getComputedStyle(grid).gridTemplateColumns.split(' ').filter(track=>parseFloat(track)>0).length
    if(!columns)return
    if(minCardWidth&&grid.style.getPropertyValue('--packed-columns')!==String(columns)){
      grid.style.setProperty('--packed-columns',String(columns))
      // On shrink an old column can become a zero-width implicit track.
      // Measure every card at the new track width before choosing its column.
      cards.forEach(card=>{card.style.gridColumn='1'})
    }
    grid.dataset.packed='true'
    if(lastColumns!==columns){assigned=[];lastColumns=columns}
    const heights=Array<number>(columns).fill(0)
    const sizes=cards.map(card=>Math.max(1,Math.ceil(card.getBoundingClientRect().height)))
    cards.forEach((card,i)=>{
      const column=assigned[i]??heights.indexOf(Math.min(...heights)),start=heights[column]
      assigned[i]=column
      card.style.gridColumn=String(column+1)
      card.style.gridRow=(start+1)+' / span '+sizes[i]
      heights[column]=start+sizes[i]+gap
    })
  }
  const observer=new ResizeObserver(pack)
  observer.observe(grid)
  cards.forEach(card=>observer.observe(card))
  pack()
  return ()=>{
    observer.disconnect();delete grid.dataset.packed;grid.style.removeProperty('--packed-columns')
    cards.forEach(card=>{card.style.removeProperty('grid-column');card.style.removeProperty('grid-row')})
  }
}
