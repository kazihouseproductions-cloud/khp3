import { type RefObject, useEffect, useEffectEvent } from "react";

export function useTimelineNavigation(
  board: RefObject<HTMLElement | null>,
  handTool: boolean,
  gutter: number,
  followPlayhead: RefObject<boolean>,
  seekAndCheckEnd: (clientX: number) => boolean,
) {
  const seekPointer = useEffectEvent(seekAndCheckEnd);
  useEffect(() => {
    const tracks = board.current;
    if (!tracks) return;
    let gesture:
      | {
          kind: "pan";
          id: number;
          x: number;
          y: number;
          left: number;
          top: number;
        }
      | {
          kind: "scrub";
          id: number;
          x: number;
          offset: number;
          follow: boolean;
        }
      | null = null;
    let capture: Element | null = null;
    let animation = 0;
    let lastFrame = 0;
    let reachedEnd = false;

    function seekVisiblePoint(clientX: number) {
      if (!tracks) return;
      const bounds = tracks.getBoundingClientRect();
      const ratio = bounds.width / tracks.offsetWidth;
      const first = bounds.left + gutter * ratio;
      const last = bounds.left + (tracks.clientWidth - 1) * ratio;
      reachedEnd = seekPointer(Math.max(first, Math.min(last, clientX)));
    }

    function edgeSpeed() {
      if (gesture?.kind !== "scrub" || !tracks) return 0;
      const bounds = tracks.getBoundingClientRect();
      const x = (gesture.x - bounds.left) * (tracks.offsetWidth / bounds.width);
      const band = Math.min(44, (tracks.clientWidth - gutter) / 4);
      if (band <= 0) return 0;
      const left = gutter + band - x;
      const right = x - (tracks.clientWidth - band);
      const depth = Math.max(left, right);
      if (depth <= 0) return 0;
      return (left > right ? -1 : 1) * (90 + 810 * Math.min(1, depth / band));
    }

    function advance(now: number) {
      animation = 0;
      if (gesture?.kind !== "scrub" || !tracks) return;
      const speed = edgeSpeed();
      if (!speed || (speed > 0 && reachedEnd)) return;
      const before = tracks.scrollLeft;
      const distance = (Math.abs(speed) * Math.min(48, now - lastFrame)) / 1000;
      tracks.scrollLeft += Math.sign(speed) * Math.max(1, distance);
      if (tracks.scrollLeft === before) return;
      seekVisiblePoint(gesture.x);
      lastFrame = now;
      animation = requestAnimationFrame(advance);
    }

    function scrub() {
      if (gesture?.kind !== "scrub") return;
      seekVisiblePoint(gesture.x);
      if (!animation && edgeSpeed()) {
        lastFrame = performance.now();
        animation = requestAnimationFrame(advance);
      }
    }

    function start(e: PointerEvent) {
      if (
        !tracks ||
        gesture ||
        e.button !== 0 ||
        !e.isPrimary ||
        !(e.target instanceof Element)
      )
        return;
      const scrubTarget = e.target.closest(".sft-ruler, .sft-playhead");
      if (scrubTarget) {
        let offset = 0;
        if (scrubTarget.matches(".sft-playhead")) {
          // Preserve the grab point inside the wider, transparent hit area.
          const bounds = scrubTarget.getBoundingClientRect();
          offset = e.clientX - (bounds.left + bounds.width / 2);
          e.preventDefault();
          e.stopPropagation();
          tracks
            .querySelector<HTMLElement>(".sft-ruler")
            ?.focus({ preventScroll: true });
        }
        gesture = {
          kind: "scrub",
          id: e.pointerId,
          x: e.clientX - offset,
          offset,
          follow: followPlayhead.current,
        };
        followPlayhead.current = false;
        capture = scrubTarget;
        capture.setPointerCapture(e.pointerId);
        scrub();
      } else if (
        handTool &&
        e.target.closest(".sft-sheet") &&
        !e.target.closest(
          ".sft-head,.sft-layer,.sft-insert-gutter,.sft-feedback-card,button:not(.sft-clip),input,select,textarea,[popover]",
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
        capture = tracks;
        tracks.setPointerCapture(e.pointerId);
        gesture = {
          kind: "pan",
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          left: tracks.scrollLeft,
          top: tracks.scrollTop,
        };
        tracks.dataset.panning = "true";
      }
    }

    function move(e: PointerEvent) {
      if (!gesture || e.pointerId !== gesture.id || !tracks) return;
      if (gesture.kind === "pan") {
        const ratio = tracks.offsetWidth / tracks.getBoundingClientRect().width;
        tracks.scrollLeft = gesture.left + (gesture.x - e.clientX) * ratio;
        tracks.scrollTop = gesture.top + (gesture.y - e.clientY) * ratio;
        if (tracks.scrollLeft !== gesture.left) followPlayhead.current = false;
      } else {
        gesture.x = e.clientX - gesture.offset;
        scrub();
      }
    }

    function finish(e?: PointerEvent) {
      if (!gesture || (e && e.pointerId !== gesture.id)) return;
      if (gesture.kind === "scrub") followPlayhead.current = gesture.follow;
      const id = gesture.id;
      gesture = null;
      if (capture?.hasPointerCapture(id)) capture.releasePointerCapture(id);
      capture = null;
      cancelAnimationFrame(animation);
      animation = 0;
      if (tracks) delete tracks.dataset.panning;
    }
    const blur = () => finish();
    tracks.addEventListener("pointerdown", start, true);
    tracks.addEventListener("pointermove", move);
    tracks.addEventListener("pointerup", finish);
    tracks.addEventListener("pointercancel", finish);
    tracks.addEventListener("lostpointercapture", finish);
    window.addEventListener("blur", blur);
    return () => {
      finish();
      tracks.removeEventListener("pointerdown", start, true);
      tracks.removeEventListener("pointermove", move);
      tracks.removeEventListener("pointerup", finish);
      tracks.removeEventListener("pointercancel", finish);
      tracks.removeEventListener("lostpointercapture", finish);
      window.removeEventListener("blur", blur);
    };
  }, [board, handTool, gutter, followPlayhead]);
}
