// Keep the transient pointer, selection and proof out of device storage and the change history.
export function awareness(client, doc, room, render, save) {
  let drag, selection, heartbeat;
  const state = { peers: [], moveNotice: "", proposal: null };
  function send(type, details = {}) {
    return (
      !!room() &&
      client.sendSheet({
        v: 1,
        type,
        room: room(),
        generation: doc.generation,
        ...details,
      })
    );
  }
  function select(target) {
    clearTimeout(selection);
    if (room())
      selection = setTimeout(() => send("selection", { target }), 100);
  }
  function release(active) {
    if (active?.reservation)
      send("release", {
        gesture: active.gesture,
        reservation: active.reservation,
      });
  }
  function reset() {
    clearTimeout(selection);
    clearInterval(drag?.renew);
    clearTimeout(drag?.deadline);
    state.proposal = null;
    state.moveNotice = "";
    drag?.finish();
    drag = undefined;
    state.peers = [];
  }
  function end(message = "", cancel = true) {
    const current = drag;
    drag = undefined;
    clearInterval(current?.renew);
    clearTimeout(current?.deadline);
    if (message && current?.proposed) state.proposal = current.proposed;
    current?.finish();
    if (cancel) release(current);
    state.moveNotice = message;
    render();
  }
  function commit() {
    if (!drag?.reservation || !drag.edit) return;
    const { reservation, gesture: changeId, baseSequence, edit } = drag;
    if (save({ changeId, baseSequence, edit, reservation })) end("", false);
    else end("Move cancelled. Wait for pending edits to sync, then try again.");
  }
  function begin(target, property, baseSequence) {
    if (drag) return;
    const gesture = crypto.randomUUID();
    if (!send("reserve", { target, property, gesture, baseSequence })) return;
    const active = { gesture, baseSequence, finish: () => {} };
    drag = active;
    active.deadline = setTimeout(() => {
      if (drag === active)
        end("No response to the move request. Check the current position.");
    }, 8000);
    state.moveNotice = "";
    state.proposal = null;
    return {
      gesture,
      cancel() {
        if (drag === active) end();
      },
      cleanup(callback) {
        active.finish = callback;
      },
      preview(edit) {
        if (drag === active) active.proposed = edit;
      },
      drop(edit) {
        if (drag === active) {
          active.proposed = edit;
          active.edit = edit;
          commit();
        }
      },
    };
  }
  function receive(message) {
    const { type, gesture, reservation } = message;
    if (type === "presence") {
      state.peers = message.peers;
      render();
      return true;
    }
    if (!["reserved", "busy", "expired", "released"].includes(type))
      return false;
    if (drag?.gesture !== gesture) {
      if (type === "reserved" && reservation) release(message);
      return true;
    }
    if (type === "busy")
      end("Someone else is moving this item. Try again when they finish.");
    else if (type === "expired")
      end("Move cancelled. Check the current position and try again.");
    else if (type === "reserved") {
      clearTimeout(drag.deadline);
      drag.deadline = setTimeout(() => {
        if (drag?.gesture === gesture)
          end("Move timed out. Check the current position.");
      }, 8000);
      if (reservation) {
        drag.reservation = reservation;
        drag.renew = setInterval(
          () => send("renew", { gesture, reservation }),
          2000,
        );
        commit();
      }
    }
    return true;
  }
  function hide() {
    if (document.hidden) {
      clearTimeout(selection);
      if (drag) end();
      send("selection", { target: null });
    } else send("heartbeat");
  }
  function cancel() {
    if (drag) end();
  }
  if (doc.kind && typeof document !== "undefined") {
    heartbeat = setInterval(() => {
      if (!document.hidden) send("heartbeat");
    }, 15000);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", cancel);
  }
  return {
    begin,
    select,
    state,
    receive,
    reset,
    blocked(command) {
      state.proposal = command.edit;
      release({ gesture: command.changeId, reservation: command.reservation });
      state.moveNotice =
        "The item was busy or changed. Check the current position and try again.";
    },
    dismiss() {
      state.proposal = null;
      state.moveNotice = "";
      render();
    },
    close() {
      clearInterval(heartbeat);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", hide);
        window.removeEventListener("blur", cancel);
      }
      reset();
    },
  };
}
