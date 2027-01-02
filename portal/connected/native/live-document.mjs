// Keep acknowledged sequence separate from optimistic state. A native
// snapshot may span several atomic operations, each with its own receipt.
export function liveDocument(session,initial,plan) {
  let sequence = initial.sequence, saving = false;
  return {
    flushDevice: () => session.current?.flushDevice?.(),
    snapshot: () => session.current.snapshot(),
    read: () => session.current.snapshot().content,
    received(state) {
      if (!saving && !this.dirty && !state.pending && state.sequence !== sequence) {
        sequence = state.sequence;
        this.refresh?.();
      }
    },
    refresh() {
      this.frame.dispatchEvent(new this.frame.Event("khp:refresh"));
    },
    async commit(data) {
      const editor = session.current;
      const check = () => {
        const snapshot = editor.snapshot();
        if (snapshot.sequence !== sequence)
          throw new Error("A collaborator changed this file. Reopen before editing further.");
        return snapshot.content;
      };
      saving = true;
      try {
        const edits = plan(check(),data);
        for (const edit of edits) {
          const current = check();
          if (["mood.connect","mood.remove"].includes(edit.operation))
            edit.revision=current.nodes.find(n=>n.id===edit.id).revision;
          if (["clip.visible","clip.move","clip.select","clip.details","clip.audio","clip.info","clip.layout","clip.remove","take.files","take.details"].includes(edit.operation))
            edit.version=current.clips.find(c=>c.id===edit.id).version;
          if(edit.operation==="cut.mix")edit.version=current.mix_version??0;
          if (edit.operation==="take.append")
            await editor.external(key=>this.take(edit,current.clips.find(c=>c.id===edit.id).version,key),edit.changeId);
          else if (edit.operation==="panel.image")
            await editor.external(changeId=>this.panelImage(edit,sequence,changeId));
          else await editor.submit(edit);
          sequence++;
        }
        check();
      } finally { saving = false; }
    },
  };
}

// Keep the frame's last visible state separate from the latest committed copy.
// A peer can advance the journal while the user is typing or while a receipt
// is in flight. Never submit a stale complete paragraph over that peer edit.
export function writingDocument(session,initial,plan,merge) {
  const adapter=liveDocument(session,initial,plan);
  let shown=structuredClone(initial.content), sequence=initial.sequence;
  let saving=false, refresh=false;
  adapter.received=function(state) {
    if (saving || this.dirty || state.pending || state.sequence===sequence) return;
    const tip=this.snapshot();
    shown=tip.content;
    sequence=tip.sequence;
    this.refresh();
  };
  adapter.finishWriting=function() {
    if (!refresh) return;
    const tip=this.snapshot();
    shown=tip.content;
    sequence=tip.sequence;
    refresh=false;
    this.refresh();
  };
  adapter.commit=async function(data) {
    const editor=session.current;
    saving=true;
    let retries=0;
    try {
      while (true) {
        const tip=editor.snapshot();
        if (tip.sequence!==sequence) refresh=true;
        const target=refresh ? merge(shown,data,tip.content) : data;
        const edits=plan(tip.content,target);
        if (!edits.length) {
          sequence=tip.sequence;
          shown=structuredClone(data);
          return;
        }
        let restart=false;
        for (const edit of edits) {
          if (editor.snapshot().sequence!==tip.sequence) {
            restart=true;
            break;
          }
          try {
            await editor.submit(edit);
          } catch (error) {
            if (!error.replan) throw error;
            restart=true;
            break;
          }
          // Advance only the portion acknowledged. A subsequent input event
          // can arrive in the frame before this batch has finished.
          if(edit.operation==="writer.splice") shown.entries=structuredClone(data.entries);
          else {
            shown.materials??={};
            if(edit.material) shown.materials[edit.key]=structuredClone(data.materials[edit.key]);
            else delete shown.materials[edit.key];
          }
          sequence=++tip.sequence;
        }
        if (!restart) {
          if (editor.snapshot().sequence!==sequence) refresh=true;
          shown=structuredClone(data);
          return;
        }
        refresh=true;
        if(++retries>4) throw Error("The file is changing quickly. Keep this tab open and save again.");
      }
    } finally { saving=false; }
  };
  return adapter;
}
