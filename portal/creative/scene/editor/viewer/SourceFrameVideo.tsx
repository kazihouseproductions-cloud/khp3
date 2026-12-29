import { useCallback, useEffect, useRef, useState } from "react";
import { mediaUrl } from "../project/storage";

export default function SourceFrameVideo({
  mediaId,
  time,
  label,
}: {
  mediaId: string;
  time: number;
  label: string;
}) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const requested = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    mediaUrl(mediaId).then(
      (url) => {
        if (active) setSrc(url);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [mediaId]);

  // Let the current seek finish before decoding the latest pointer position.
  const sync = useCallback(() => {
    const el = video.current;
    if (!el || !el.readyState || el.seeking || requested.current === time)
      return;
    requested.current = time;
    el.currentTime = time;
  }, [time]);
  useEffect(sync, [sync]);

  if (failed) return <span>Frame unavailable</span>;
  if (!src) return <span>Loading frame…</span>;
  return (
    <video
      ref={video}
      aria-label={label}
      src={src}
      preload="auto"
      muted
      playsInline
      onLoadedMetadata={sync}
      onSeeked={sync}
      onError={() => setFailed(true)}
    />
  );
}
