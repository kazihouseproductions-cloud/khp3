import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "../project/storage";

const frames = new Map<string, Promise<string[]>>();
const waiting: (() => void)[] = [];
let decoding = 0;

async function decodeSlot<T>(job: () => Promise<T>) {
  if (decoding >= 2)
    await new Promise<void>((resolve) => waiting.push(resolve));
  else decoding++;
  try {
    return await job();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else decoding--;
  }
}

function mediaEvent(video: HTMLVideoElement, event: string, act?: () => void) {
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      clean();
      resolve();
    };
    const failed = () => {
      clean();
      reject(new Error("Frame unavailable"));
    };
    const timeout = window.setTimeout(failed, 8000);
    const clean = () => {
      window.clearTimeout(timeout);
      video.removeEventListener(event, done);
      video.removeEventListener("error", failed);
    };
    video.addEventListener(event, done, { once: true });
    video.addEventListener("error", failed, { once: true });
    act?.();
  });
}

function sampleFrames(
  mediaId: string,
  offset: number,
  length: number,
  count: number,
) {
  const key = `${mediaId}:${offset}:${length}:${count}`;
  let result = frames.get(key);
  if (!result) {
    result = decodeSlot(async () => {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      try {
        const url = await mediaUrl(mediaId);
        await mediaEvent(video, "loadeddata", () => {
          video.src = url;
          video.load();
        });
        const canvas = document.createElement("canvas");
        canvas.width = 144;
        canvas.height = Math.max(
          1,
          Math.round((144 * video.videoHeight) / (video.videoWidth || 144)),
        );
        const context = canvas.getContext("2d");
        if (!context) return [];
        const images: string[] = [];
        for (let index = 0; index < count; index++) {
          const time = Math.max(
            0,
            Math.min(
              video.duration - 1 / 24,
              offset + (length * (index + 0.5)) / count,
            ),
          );
          if (Math.abs(video.currentTime - time) > 0.01)
            await mediaEvent(video, "seeked", () => {
              video.currentTime = time;
            });
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          images.push(canvas.toDataURL("image/jpeg", 0.62));
        }
        return images;
      } finally {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    }).catch(() => []);
    frames.set(key, result);
    if (frames.size > 96) frames.delete(frames.keys().next().value as string);
  }
  return result;
}

export default function Filmstrip({
  mediaId,
  offset,
  length,
  width,
  thumbnail,
}: {
  mediaId: string;
  offset: number;
  length: number;
  width: number;
  thumbnail?: string;
}) {
  const element = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => setImages([]), [mediaId]);
  const [height, setHeight] = useState(40);
  const [ratio, setRatio] = useState(16 / 9);
  const tiles = Math.max(
    1,
    Math.min(256, Math.ceil(width / Math.max(1, height * ratio))),
  );
  const count = Math.min(32, tiles);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const observer = new ResizeObserver(() =>
      setHeight(node.clientHeight || 40),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root: node.closest(".sft-board"), rootMargin: "300px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (visible && mediaId)
        void sampleFrames(mediaId, offset, length, count).then((value) => {
          if (active) setImages(value);
        });
    }, 90);
    return () => {
      window.clearTimeout(timer);
      active = false;
    };
  }, [visible, mediaId, offset, length, count]);
  return (
    <span
      ref={element}
      className="sft-filmstrip"
      aria-hidden="true"
      data-sampled={!!images.length}
    >
      {images.length
        ? Array.from({ length: tiles }, (_, index) => (
            <img
              key={index}
              src={
                images[
                  Math.min(
                    images.length - 1,
                    Math.floor((index * images.length) / tiles),
                  )
                ]
              }
              alt=""
              draggable={false}
              onLoad={
                index === 0
                  ? (event) => {
                      const img = event.currentTarget;
                      if (img.naturalHeight)
                        setRatio(img.naturalWidth / img.naturalHeight);
                    }
                  : undefined
              }
            />
          ))
        : thumbnail
          ? Array.from({ length: tiles }, (_, index) => (
              <img
                key={index}
                className="sft-filmstrip-poster"
                src={thumbnail}
                alt=""
                draggable={false}
                onLoad={
                  index === 0
                    ? (event) => {
                        const img = event.currentTarget;
                        if (img.naturalHeight)
                          setRatio(img.naturalWidth / img.naturalHeight);
                      }
                    : undefined
                }
              />
            ))
          : null}
    </span>
  );
}
