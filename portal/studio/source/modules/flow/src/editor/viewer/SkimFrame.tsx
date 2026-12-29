import { useRef, useEffect } from "react";
import { useMediaUrl } from "../review/reviewCommon";
export default function SkimFrame({
  id,
  at,
  poster,
}: {
  id?: string;
  at: number;
  poster?: string;
}) {
  const url = useMediaUrl(id),
    ref = useRef<HTMLVideoElement>(null);
  function update() {
    const video = ref.current;
    if (!video || video.readyState < 1) return;
    const t = Math.max(0, Math.min(at, video.duration - 0.001));
    if (Number.isFinite(t) && Math.abs(video.currentTime - t) > 0.001)
      video.currentTime = t;
  }
  useEffect(update, [url, at]);
  return id ? (
    <video
      key={id}
      muted
      playsInline
      ref={ref}
      src={url || undefined}
      poster={poster}
      onLoadedMetadata={update}
      preload="auto"
    />
  ) : null;
}
