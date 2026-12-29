export type DragPointer = {
  pointerId: number;
  clientX: number;
  clientY: number;
};
type CaptureSurface = EventTarget & {
  setPointerCapture: (id: number) => void;
  hasPointerCapture: (id: number) => boolean;
  releasePointerCapture: (id: number) => void;
};
type Callbacks = {
  start: () => void;
  move: (pointer: DragPointer) => void;
  drop: (pointer: DragPointer) => void;
  click: () => void;
  cancel: () => void;
};

/**
 * Own the gesture outside any clip DOM node or render. The preview may replace
 * its clip, move lanes or select another inspector without losing pointer-up.
 */
export function pointerDrag(
  surface: CaptureSurface,
  events: EventTarget,
  callbacks: () => Callbacks,
) {
  let origin: (DragPointer & { started: boolean }) | null = null;
  function clean() {
    const active = origin;
    origin = null;
    events.removeEventListener("pointermove", move);
    events.removeEventListener("pointerup", release);
    events.removeEventListener("pointercancel", cancelPointer);
    events.removeEventListener("blur", cancel);
    events.removeEventListener("keydown", key);
    surface.removeEventListener("lostpointercapture", lost);
    if (active && surface.hasPointerCapture(active.pointerId))
      surface.releasePointerCapture(active.pointerId);
  }
  function advance(pointer: DragPointer) {
    const current = origin;
    if (!current || pointer.pointerId !== current.pointerId) return false;
    if (
      !current.started &&
      Math.hypot(
        pointer.clientX - current.clientX,
        pointer.clientY - current.clientY,
      ) >= 5
    ) {
      current.started = true;
      callbacks().start();
    }
    if (origin === current && current.started) callbacks().move(pointer);
    return origin === current;
  }
  function move(event: Event) {
    advance(event as unknown as DragPointer);
  }
  function release(event: Event) {
    const pointer = event as unknown as DragPointer;
    if (!advance(pointer) || !origin) return;
    const started = origin.started;
    clean();
    if (started) callbacks().drop(pointer);
    else callbacks().click();
  }
  function cancel() {
    if (!origin) return;
    clean();
    callbacks().cancel();
  }
  function cancelPointer(event: Event) {
    if ((event as unknown as DragPointer).pointerId === origin?.pointerId)
      cancel();
  }
  function lost(event: Event) {
    if (event.target === surface) cancelPointer(event);
  }
  function key(event: Event) {
    if ((event as KeyboardEvent).key === "Escape") cancel();
  }
  return {
    begin(pointer: DragPointer) {
      cancel();
      origin = { ...pointer, started: false };
      events.addEventListener("pointermove", move);
      events.addEventListener("pointerup", release);
      events.addEventListener("pointercancel", cancelPointer);
      events.addEventListener("blur", cancel);
      events.addEventListener("keydown", key);
      surface.addEventListener("lostpointercapture", lost);
      // Window listeners still complete the gesture when capture is unavailable.
      try {
        surface.setPointerCapture(pointer.pointerId);
      } catch {
        /* The pointer may already have ended. */
      }
    },
    cancel,
  };
}
