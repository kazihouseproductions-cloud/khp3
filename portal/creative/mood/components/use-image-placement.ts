import { MediaUploadCancellationError, MediaUploadCancelled } from "../../local";
import {
  type ChangeEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Point } from "../lib/board-geometry";
import type { BoardImage } from "../lib/board-model";

export function useImagePlacement({
  onPlace,
  onRetain,
  onSelect,
  announce,
  persist,
  upload,
}: {
  onPlace: (image: BoardImage, point: Point) => void;
  onRetain: (url: string) => void;
  onSelect: () => void;
  announce: (message: string) => void;
  persist: boolean;
  upload?: (file: File, signal: AbortSignal) => Promise<{ src: string; assetVersionId: string }>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BoardImage | null>(null);
  const [uploading, setUploading] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cursor, setCursor] = useState<Point>({ x: 0, y: 0 });
  const pendingRef = useRef<BoardImage | null>(null);
  const urlRef = useRef<string | null>(null);
  const cursorRef = useRef<Point>({ x: 0, y: 0 });
  const requestRef = useRef(0);
  const transfer = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const cancel = useCallback(() => {
    requestRef.current += 1;
    if (transfer.current && !transfer.current.signal.aborted) {
      transfer.current.abort(new MediaUploadCancelled());
      setCancelling(true);
    }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    pendingRef.current = null;
    setPending(null);
  }, []);
  useEffect(() => {
    mounted.current = true;
    function move(event: globalThis.PointerEvent) {
      cursorRef.current = { x: event.clientX, y: event.clientY };
      if (pendingRef.current) setCursor(cursorRef.current);
    }
    function key(event: KeyboardEvent) {
      if (
        urlRef.current &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        ["v", "h", "c", "n", "t"].includes(event.key.toLowerCase()) &&
        !(event.target as HTMLElement).closest("input, textarea, [contenteditable], dialog")
      )
        cancel();
      if (event.key === "Escape" && urlRef.current) {
        event.preventDefault();
        cancel();
      }
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", key);
    return () => {
      mounted.current = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", key);
      requestRef.current += 1;
      transfer.current?.abort();
      transfer.current = null;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, [cancel]);

  function choose() {
    if (transfer.current) return;
    cancel();
    onSelect();
    inputRef.current?.click();
  }
  async function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || transfer.current) return;
    cancel();
    if (file.type && !file.type.startsWith("image/")) {
      announce("Choose an image file.");
      return;
    }
    const request = ++requestRef.current;
    const url = URL.createObjectURL(file);
    urlRef.current = url;
    let controller: AbortController | undefined;
    try {
      const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const image = new window.Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => reject(new Error("Image could not be opened"));
        image.src = url;
      });
      if (request !== requestRef.current) return;
      if (!dimensions.width || !dimensions.height) throw new Error("Empty image");
      let uploaded: Awaited<ReturnType<NonNullable<typeof upload>>> | null = null;
      if (upload) {
        controller = new AbortController();
        transfer.current = controller;
        setUploading(file.name);
        uploaded = await upload(file, controller.signal);
      }
      const src =
        uploaded?.src ??
        (persist
          ? await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(file);
            })
          : url);
      if (request !== requestRef.current) return;
      const image = {
        src,
        name: file.name,
        ...dimensions,
        ...(uploaded && { assetVersionId: uploaded.assetVersionId }),
      };
      pendingRef.current = image;
      setPending(image);
      setCursor(cursorRef.current);
    } catch (error) {
      if (request === requestRef.current) {
        transfer.current = null;
        setUploading("");
        cancel();
        announce(
          error instanceof Error
            ? error.message
            : "This image could not be opened. Choose another file.",
        );
      } else if (mounted.current && error instanceof MediaUploadCancellationError) {
        announce(error.message);
      }
    } finally {
      if (controller && transfer.current === controller) {
        transfer.current = null;
        setUploading("");
        setCancelling(false);
      }
    }
  }
  function onPointerDownCapture(event: PointerEvent<HTMLDivElement>) {
    const image = pendingRef.current;
    if (!image || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onPlace(image, { x: event.clientX, y: event.clientY });
    if (image.src === urlRef.current) onRetain(image.src);
    else if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    pendingRef.current = null;
    setPending(null);
  }
  return {
    inputRef,
    pending,
    uploading,
    cancelling,
    cursor,
    choose,
    cancel,
    onChange,
    onPointerDownCapture,
  };
}
