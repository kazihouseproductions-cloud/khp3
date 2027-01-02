import { applySequence,shareTake } from "./native/sequence-plan.mjs";
import { applyLayers } from "./native/cut-plan.mjs";
import { applyWriting } from "./native/writing-plan.mjs";
import { applyStoryEdit } from "./story-edits.mjs";
import { sheetJournal, validatedQueue } from "./sheet-journal.mjs";
import { awareness } from "./awareness.mjs";
// Translate the existing position-based renderer at the edge. Only stable IDs cross the socket.
export function displaySheet(state, order, set) {
  return {
    get(key) {
      if (key === "kind") return "sheet";
      if (key === "rows") return state.rows.length;
      if (key === "cols") return state.columns.length;
      if (key === "order39") {
        const saved=state.values["column-order"]?.value;
        return saved?saved.split(",").map(id=>state.columns.indexOf(id)).filter(i=>i>=0):order;
      }
      if (key.startsWith("heading"))
        return state.values["heading/" + state.columns[Number(key.slice(7))]]
          ?.value;
      if (key.startsWith("cell/")) {
        const [, r, c] = key.split("/");
        return state.values["cell/" + state.rows[r] + "/" + state.columns[c]]
          ?.value;
      }
    },
    set(key, value) {
      if (key === "order39") return set({operation:"column.order",columns:value.map(i=>state.columns[i])});
      if (key === "rows" || key === "cols")
        return set({
          operation: key === "rows" ? "row.append" : "column.append",
          id: crypto.randomUUID(),
        });
      if (key.startsWith("heading"))
        return set({
          operation: "heading.set",
          column: state.columns[Number(key.slice(7))],
          value,
        });
      const [, r, c] = key.split("/");
      set({
        operation: "cell.set",
        row: state.rows[r],
        column: state.columns[c],
        value,
      });
    },
  };
}

function apply(state, change) {
  if (state.entries) return applyWriting(state,change.target ? change.value : change);
  if (state.format === "mood/1") {
    // Reflect a pending input choice immediately. Generation remains disabled
    // until the authorized node revision arrives from the shared journal.
    if (!change.target) {
      if(change.operation==="mood.layout"){
        state.layout=change.layout;
        return;
      }
      const selected = state.nodes.find((n) => n.id === change.id);
      if (
        !selected &&
        change.rectangle &&
        ["mood.text", "mood.generator","mood.card"].includes(change.operation)
      )
        state.nodes.push({
          id: change.id,
          kind: change.card || change.operation.slice(5),
          text: change.text,
          rectangle: change.rectangle,
          sources: [],
          revision: 0,
        });
      if (selected && change.operation === "mood.move")
        selected.rectangle = change.rectangle;
      if (selected && change.operation === "mood.text")
        selected.text = change.text;
      if (selected && change.operation === "mood.connect")
        selected.sources = change.sources;
      return;
    }
    if(change.value.layout){
      state.layout=change.value.layout;
      return;
    }
    const { id, node } = change.value;
    const index = state.nodes.findIndex((n) => n.id === id);
    if (!node) {
      if (index >= 0) state.nodes.splice(index, 1);
      state.removed.push(id);
    } else if (index >= 0) state.nodes[index] = node;
    else state.nodes.push(node);
    return;
  }
  if (state.format === "cut/1") {
    const op = change.target ? change.value : change;
    const { operation, id, start, track, label } = op;
    if(operation==="cut.sequence")return applySequence(state,op,change.sequence);
    if(operation==="cut.mix"){
      state.sounds=op.sounds;
      if(change.sequence)state.mix_version=change.sequence;
      return;
    }
    if(operation==="cut.layers")return applyLayers(state,op,change.sequence);
    const clip = state.clips.find((c) => c.id === id);
    if (operation === "clip.append") {
      if (!clip)
        state.clips.push({
          id,
          start,
          track,
          label,
          visible: true,
          takes: [],
          active: null,
          version: change.sequence,
        });
      return;
    }
    if (!clip) return;
    if (operation === "clip.remove") {
      state.clips.splice(state.clips.indexOf(clip),1);
      if(state.sounds?.some(t=>t.anchor===clip.id)){
        state.sounds=state.sounds.filter(t=>t.anchor!==clip.id);
        if(change.sequence)state.mix_version=change.sequence;
      }
      for(const child of state.clips)if(child.layout?.parent_id===clip.id){
        child.layout.parent_id=null;
        if(change.sequence)child.version=change.sequence;
      }
    }
    if (operation === "clip.info") clip.info=op.info;
    if (operation === "clip.layout") clip.layout=op.layout;
    if (operation === "clip.audio") clip.audio=op.audio;
    if (operation === "clip.details") Object.assign(clip,{label,details:op.details});
    if ((operation==="clip.move" || operation==="clip.select") &&
        (op.trim || op.speed_quarters || op.play_frames || (operation==="clip.select" && clip.active!==op.take_id))) {
      if(op.speed_quarters)clip.speed_quarters=op.speed_quarters;
      clip.play_frames=op.play_frames??null;
    }
    if (operation === "clip.move") {
      Object.assign(clip, { start, track });
      if (op.trim) clip.trim = op.trim;
    }
    if (operation === "clip.visible") clip.visible = op.visible;
    if (operation === "take.append") clip.takes.push(op.take);
    if(operation==="take.files"){
      const take=clip.takes.find(t=>t.id===op.take_id);
      if(take){take.attachments=op.attachments;shareTake(state,take,change.sequence);}
    }
    if (operation === "take.details") {
      const take=clip.takes.find(t=>t.id===op.take_id);
      if(take)Object.assign(take,{stage:op.stage,display_name:op.display_name??null,
        review_status:op.review_status,timing_pending:op.timing_pending});
      if(take)shareTake(state,take,change.sequence);
    }
    if (operation === "clip.select" && (clip.active !== op.take_id || op.trim)) {
      clip.active = op.take_id;
      clip.trim = op.trim??null;
    }
    if (change.sequence) clip.version = change.sequence;
    return;
  }
  if (state.format === "story/1")
    return applyStoryEdit(state, change.target ? change.value : change);
  if (
    change.operation === "row.append" ||
    change.operation === "column.append"
  ) {
    const key = change.operation === "row.append" ? "rows" : "columns";
    const id = change.id || change.value;
    if (!state[key].includes(id)) state[key].push(id);
    return;
  }
  if (change.operation === "column.order"){
    state.values["column-order"]={value:change.value ?? change.columns.join(","),sequence:change.sequence};
    return;
  }
  const key =
    change.target ||
    (change.operation === "cell.set"
      ? "cell/" + change.row + "/" + change.column
      : "heading/" + change.column);
  state.values[key] = { value: change.value, sequence: change.sequence };
}

export function sheetSession(client, doc, checkpoint, update) {
  const base = structuredClone(checkpoint.content);
  let sequence = checkpoint.sequence,
    room,
    live = false,
    sending = false,
    canEdit = false,
    conflict = "",
    denied = false;
  const queue = [];
  const acknowledgements = new Map();
  let replan;
  function settle(id, reason) {
    const waiter = acknowledgements.get(id);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    acknowledgements.delete(id);
    if (reason) waiter.reject(reason instanceof Error ? reason : new Error(reason));
    else waiter.resolve();
  }
  function interrupt(reason) {
    for (const id of acknowledgements.keys()) settle(id, reason);
  }
  const peers = awareness(
    client,
    doc,
    () => live && room,
    render,
    (change) => {
      if (!editable() || !live || queue.length) return false;
      queue.push(change);
      render();
      pump();
      return true;
    },
  );
  let closed = false,
    recovering = false,
    restored,
    recoveryMessage = "",
    lastSync;
  const journal =
    (doc.writing_recovery || ["sheet", "story", "cut", "mood"].includes(doc.kind)) &&
    doc.can_edit &&
    client.openDeviceJournal
      ? sheetJournal(client, doc, () => {
          render();
          pump();
        })
      : undefined;
  function editable() {
    return (
      !closed &&
      !denied &&
      !recovering &&
      !restored &&
      canEdit &&
      !conflict &&
      (live || !!journal?.status.available)
    );
  }
  async function recover(row) {
    if (!journal || !live || queue.length || !editable()) return;
    recovering = true;
    recoveryMessage = "";
    render();
    try {
      const data = await journal.recover(row);
      if (closed || denied || !live || !canEdit || conflict || queue.length)
        return;
      const pending = validatedQueue(data, doc.generation, sequence, base);
      restored = row;
      queue.push(...pending);
    } catch {
      recoveryMessage =
        "Could not verify these edits. Check the connection, document and permissions. The sealed copy remains on this device.";
    } finally {
      recovering = false;
      render();
      pump();
    }
  }
  let requested,
    waiting = false,
    warning = false;
  function canNavigate(next) {
    if (!queue.length || denied) return true;
    requested = next;
    waiting = false;
    render();
    return false;
  }
  function render() {
    if (closed) return;
    if (!!queue.length !== warning) {
      warning = !!queue.length;
      if (warning) window.addEventListener("beforeunload", beforeUnload);
      else window.removeEventListener("beforeunload", beforeUnload);
    }
    if (requested && waiting && live && !queue.length && !journal?.status.writing && !conflict && !denied) {
      const next = requested;
      requested = undefined;
      waiting = false;
      next();
    }
    const current = structuredClone(base);
    for (const pending of queue) apply(current, pending.edit);
    update({
      content: current,
      ...peers.state,
      sequence,
      live,
      canEdit: editable(),
      lastSync,
      recovering,
      recoveryMessage,
      device: journal && {
        ...journal.status,
        stored: !!restored || journal.status.stored,
      },
      pending: queue.length,
      pendingIds: new Set(queue.map((item) => item.edit.id).filter(Boolean)),
      awaitingOnline: queue.some(
        (item) => item.reservation || item.edit.operation === "mood.image",
      ),
      leaving: !!requested,
      waiting,
      conflict,
      denied,
    });
  }
  function pump() {
    if (
      closed ||
      denied ||
      !live ||
      !queue.length ||
      replan ||
      sending ||
      !canEdit ||
      conflict ||
      journal?.status.writing
    )
      return;
    sending = client.sendSheet({
      v: 1,
      type: "change",
      room,
      generation: doc.generation,
      ...queue[0],
    });
    if (!sending) {
      live = false;
      render();
    }
  }
  function connect() {
    peers.reset();
    room = undefined;
    live = sending = false;
    client.sendSheet({
      v: 1,
      type: "resume",
      document: doc.id,
      generation: doc.generation,
      sequence,
    });
  }
  function received(message) {
    if (closed || denied) return;
    const { type } = message;
    if (type === "connected") {
      connect();
      return;
    }
    if (type === "disconnected") {
      peers.reset();
      live = sending = false;
      render();
      return;
    }
    if (message.document && message.document !== doc.id) return;
    if (type === "denied") {
      interrupt("Access changed.");
      peers.reset();
      denied = true;
      live = false;
      journal?.close();
      queue.splice(0);
      render();
      return;
    }
    if (type === "conflict") {
      const pending=queue[0];
      if (message.code==="head_changed" && !restored && !replan && queue.length===1 &&
          pending.edit.operation.startsWith("writer.") && acknowledgements.has(pending.changeId)) {
        // The server closed the stale room without applying this operation.
        // Catch up before asking the still-open writer to plan a fresh splice.
        replan=pending.changeId;
        connect();
        render();
        return;
      }
      interrupt("The server rejected a pending edit.");
      peers.reset();
      live = false;
      conflict =
        "This edit was rejected. Review the pending value before refreshing.";
      render();
      return;
    }
    if (
      message.generation !== doc.generation ||
      (room && message.room !== room)
    )
      return;
    room = message.room;
    if (peers.receive(message)) return;
    if (type === "blocked" && queue[0]?.changeId === message.changeId) {
      const failed = queue.shift();
      settle(failed.changeId,"An edit was blocked. Check the latest revision.");
      sending = false;
      peers.blocked(failed);
      if (!restored) journal?.save(queue);
      else
        conflict =
          "One recovered change could not be applied. Review the saved copy.";
    }
    if (type === "applied") {
      if (message.sequence > sequence + 1) {
        connect();
        render();
        return;
      }
      if (message.sequence === sequence + 1) {
        apply(base, message);
        sequence++;
        if (!queue.some(row=>row.changeId===message.changeId)) settle(message.changeId);
      }
    }
    if (type === "accepted" || type === "applied") {
      if (
        queue[0]?.changeId === message.changeId &&
        message.sequence <= sequence
      ) {
        queue.shift();
        settle(message.changeId);
        sending = false;
        lastSync = Date.now();
        if (!queue.length) {
          if (restored) {
            journal.retire(restored);
            restored = undefined;
            recoveryMessage = "All recovered edits were confirmed by the NAS.";
          } else journal?.save(queue);
        }
      }
    }
    if (type === "ready") {
      live = sequence === message.head;
      canEdit = message.edit;
      if (live) lastSync = Date.now();
      if (live && replan) {
        if (canEdit && queue[0]?.changeId===replan && acknowledgements.has(replan)) {
          queue.shift();
          // Keep the sealed recovery copy until the replacement is acknowledged.
          settle(replan,Object.assign(new Error("The document changed."),{replan:true}));
        } else {
          conflict="Review your pending edit before reopening this document.";
          interrupt(conflict);
        }
        replan=undefined;
      }
      if (!live) connect();
      if (!canEdit && queue.length)
        conflict =
          "Edit permission ended. Your pending changes haven’t been saved.";
    }
    render();
    pump();
  }
  function change(edit) {
    if (!editable()) return;
    if (!live && edit.operation === "mood.image") return;
    if (
      ["cut", "mood"].includes(doc.kind) &&
      queue.some((item) => item.edit.id === edit.id)
    )
      return;
    if (
      queue.some(
        (row) => row.reservation || row.edit.operation === "mood.image",
      )
    )
      return;
    if (
      (edit.value?.length ?? 0) >
        (edit.operation === "heading.set" ? 120 : 2048) ||
      queue.length >= 128
    ) {
      conflict =
        "The pending edit exceeds this document’s limits. Check the last saved value before refreshing.";
      render();
      return;
    }
    const changeId = crypto.randomUUID();
    queue.push({ changeId, baseSequence: sequence, edit });
    journal?.save(queue);
    render();
    pump();
    return changeId;
  }

  // Native editors batch changes during a gesture. Wait for each durable
  // receipt before computing the predecessor of the next operation.
  async function submit(edit) {
    if (!editable() || queue.length) throw new Error("Wait for the document to sync.");
    const [kind, verb] = edit.operation.split(".");
    const property = verb === "retime" ? "timing" :
      verb === "move" ? kind === "mood" ? "geometry" : kind === "clip" ? "timing" : "order" : null;
    if (!live && (property || edit.operation==="mood.image"))
      throw new Error("Reconnect to confirm positions and media.");
    const reservation = property && peers.begin(
      { id:edit.id, kind:kind === "mood" ? "node" : kind }, property, sequence);
    const key = property ? reservation?.gesture : change(edit);
    if (!key) throw new Error("This change could not be queued.");
    await new Promise((resolve,reject) => {
      const timer = live ? setTimeout(() => settle(key,"Waiting for the server. Reopen to check the latest version."),30000) : undefined;
      acknowledgements.set(key,{resolve,reject,timer});
      if (reservation) {
        reservation.cleanup(() => {
          if (!queue.some(item=>item.changeId===key)) settle(key,"This item is being edited. Try again.");
        });
        reservation.drop(edit);
      }
    });
  }
  const unsubscribe = client.subscribeSheet(received, canNavigate);
  function beforeUnload(e) {
    if (queue.length) {
      e.preventDefault();
      e.returnValue = true;
    }
  }
  return {
    change,
    submit,
    external(write,key=crypto.randomUUID()) {
      if (!editable() || !live || queue.length) return Promise.reject(new Error("Wait for this file to sync."));
      return new Promise((resolve,reject) => {
        const timer=setTimeout(()=>settle(key,"Waiting for the media receipt. Check the latest version."),20000);
        acknowledgements.set(key,{resolve,reject,timer});
        write(key).catch(()=>settle(key,"Could not verify the media placement. Check access and the latest revision."));
      });
    },
    flushDevice: () => journal?.flush(),
    snapshot: () => ({sequence, content: structuredClone(base)}),
    select: peers.select,
    dismissMove: peers.dismiss,
    begin(target, property) {
      if (!editable() || !live || queue.length) return;
      return peers.begin(target, property, sequence);
    },
    recover,
    discard(row) {
      if (journal && live && !queue.length && editable()) journal.retire(row);
    },
    stay() {
      requested = undefined;
      waiting = false;
      render();
    },
    syncAndClose() {
      waiting = true;
      render();
      pump();
    },
    close() {
      interrupt("Document closed.");
      peers.close();
      closed = true;
      journal?.close();
      unsubscribe();
      if (room) client.sendSheet({ v: 1, type: "leave", room });
      window.removeEventListener("beforeunload", beforeUnload);
    },
  };
}
