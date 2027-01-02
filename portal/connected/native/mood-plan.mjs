import {cleanFields} from "./writing-plan.mjs";
import {picture,version} from "./media.mjs";

function same(a,b) {
  return a.x===b.x && a.y===b.y && a.width===b.width && a.height===b.height;
}

export const tools = ["folder","list","frame","slot","asset","shortcut"];

export function moodPlan({nodes,layout}, {cards,links,tabs,crew,discussions,artwork,references}, documentId) {
  const edits = [], generators = new Map(), kinds=new Map(cards.map(c=>[c.id,c.kind]));
  const next={cards:{},links:[],...(references&&{references}),...(artwork&&{artwork}),...(discussions&&{discussions}),...(tabs&&{tabs}),...(crew&&{crew})};
  for (const card of cards) {
    const {id,kind,rectangle,text} = card, node = nodes.find(n=>n.id===id);
    if (![...tools,"generator","note","reference"].includes(kind))
      throw new Error("This card needs a saved project source.");
    const detail=cleanFields({...card.detail,...(card.folder?{folder:card.folder}:{})});
    if(Object.keys(detail).length)next.cards[id]=detail;
    if (kind==="generator") generators.set(id,[]);
    if (!node) {
      if(tools.includes(kind)) edits.push({operation:"mood.card",card:kind,id,text,rectangle});
      else if (kind==="reference") edits.push({operation:"mood.image",id,rectangle,image:version(card.src)});
      else edits.push(kind==="generator" ? {operation:"mood.generator",id,rectangle} :
        {operation:"mood.text",id,rectangle,text});
    } else {
      if (node.kind==="slot"&&kind==="reference" || node.kind==="image" && card.src!==picture(node.image))
        edits.push({operation:"mood.image",id,image:version(card.src)});
      if (!["image","generator"].includes(node.kind) && node.text!==text) edits.push({operation:"mood.text",id,text});
      if (!same(node.rectangle,rectangle)) edits.push({operation:"mood.move",id,rectangle});
    }
  }
  for (const {from,to} of links) {
    if(!kinds.has(from)||!kinds.has(to)) continue;
    const target=generators.has(to)?to:generators.has(from)?from:null;
    if(target){
      const source=target===to?from:to;
      if(!["note","reference"].includes(kinds.get(source)))
        throw new Error("Connect notes or project pictures to a generator.");
      generators.get(target).push(source);
    }else next.links.push({source:from,target:to});
  }
  for (const [id,linked] of generators) {
    const order=cards.find(c=>c.id===id)?.order||[];
    const sources=[...new Set([...order.filter(k=>linked.includes(k)),...linked])];
    if (JSON.stringify(nodes.find(n=>n.id===id)?.sources||[])!==JSON.stringify(sources))
      edits.push({operation:"mood.connect",id,sources});
  }
  if(JSON.stringify(cleanFields(layout||{cards:{},links:[]}))!==JSON.stringify(cleanFields(next)))
    edits.push({operation:"mood.layout",id:documentId,layout:next});
  const removed = nodes.filter(n=>!cards.some(c=>c.id===n.id));
  for (const {id} of removed.sort((a,b)=>b.sources.length-a.sources.length))
    edits.push({operation:"mood.remove",id});
  return edits;
}
