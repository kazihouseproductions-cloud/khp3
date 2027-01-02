// Both speculative and committed edits address the IDs stored in the revision.
export function applyStoryEdit(story, edit) {
  const { shots } = story;
  const { id, operation } = edit;
  if (operation === "story.maps") {
    const {bible39,scenePlans51,defaultMaps51}=edit;
    Object.assign(story,{bible39,scenePlans51,defaultMaps51});
    return;
  }
  if (operation === "story.mix") { story.sounds=edit.sounds; return; }
  if (operation === "story.script") { story.script=edit.script; return; }
  if (operation === "story.settings") {
    if (story.fps!==edit.fps) for (const shot of shots)
      for (const panel of shot.panels)
        panel.frames=Math.max(1,Math.round(panel.frames*edit.fps/story.fps));
    Object.assign(story,{fps:edit.fps,width:edit.width,timeMode:edit.timeMode});
    return;
  }
  if (operation === "shot.append") {
    if (!shots.some((x) => x.id === id))
      shots.push({
        id,
        scene: edit.scene,
        description: edit.description || "",
        panels: [{ id: edit.panel, frames: 24, caption: "", camera: "" }],
      });
    return;
  }
  if (operation === "panel.append") {
    const panels = shots.find((x) => x.id === edit.shot)?.panels;
    if (panels && !panels.some((x) => x.id === id))
      panels.push({
        id,
        frames: edit.frames ?? 24,
        caption: edit.caption || "",
        camera: "",
      });
    return;
  }
  const items = operation.startsWith("shot.")
    ? shots
    : shots.find((s) => s.panels.some((p) => p.id === id))?.panels;
  const item = items?.find((x) => x.id === id);
  if (!item) return;
  if (operation==="shot.direction") {
    item.direction=edit.direction;
    item.scene=edit.scene;
  } else if (operation.endsWith(".remove")) {
    if(operation==="shot.remove"&&story.sounds)
      story.sounds=story.sounds.filter(t=>t.anchor!==id);
    if (operation==="panel.remove") {
      const shot=shots.find(s=>s.panels===items);
      if(shot?.direction?.masterPanelId===id)shot.direction.masterPanelId=null;
    }
    items.splice(items.indexOf(item),1);
    story.started=true;
  } else if (operation.endsWith(".move")) {
    const remaining = items.filter((x) => x !== item);
    const before =
      edit.before === null
        ? remaining.length
        : remaining.findIndex((x) => x.id === edit.before);
    if (before < 0) return;
    items.splice(items.indexOf(item), 1);
    items.splice(before, 0, item);
  } else if (operation === "panel.retime") item.frames = edit.frames;
  else if (operation === "shot.description") item.description = edit.value;
  else if (operation === "panel.caption") item.caption = edit.value;
  else if(operation==="panel.feedback"){
    item.review59??=[];
    if(!item.review59.some(n=>n.id===edit.note.id))item.review59.push({...edit.note});
  } else if(operation==="panel.resolve"){
    const note=item.review59?.find(n=>n.id===edit.review_id);
    if(note)note.done=edit.done;
  }
  else if (operation === "panel.call") item.call45=edit.call45;
  else if (operation === "panel.motion") item.motion = edit.motion;
  else if (operation === "panel.camera") item.camera = edit.value;
  else if (operation === "panel.image")
    item[edit.slot === "panel_rough" ? "rough" : edit.slot === "panel_color" ? "colorStudy" : "image"] = {
      artwork: edit.artwork,
      file_id: edit.file_id,
      version_id: edit.version_id,
      sequence: edit.sequence,
    };
}

export function reposition(operation, items, index, delta) {
  const item = items[index],
    others = items.filter((x) => x !== item);
  const pos = index + delta;
  return {
    operation,
    id: item.id,
    previous: items[index - 1]?.id ?? null,
    after: others[pos - 1]?.id ?? null,
    before: others[pos]?.id ?? null,
  };
}
