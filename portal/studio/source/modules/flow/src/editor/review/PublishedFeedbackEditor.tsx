import { type PointerEvent, useEffect, useRef, useState } from "react";
import { png } from "../media/frameCapture";
import { feedbackFrameTags } from "../project/frameFeedback";
import {
  editPublishedFeedback,
  type FeedbackContent,
} from "../project/sharedReview";
import { discardMediaBatch, saveReviewMediaBatch as saveMediaBatch } from "../project/storage";
import type { Edit, Feedback, FrameStroke } from "../project/types";
import { paintStrokes } from "./frameAnnotations";
import { paintFrameTag } from "./paintFrameTag";
import { useMediaUrl } from "./reviewCommon";
import { defaultBrush, shapedPoints } from "./brush";
import BrushControls from "./BrushControls";

export function PublishedFeedbackEditor({
  item,
  base: initialBase,
  clipName,
  edit,
  close,
}: {
  item: Feedback;
  base?: string;
  clipName: string;
  edit: Edit;
  close: () => void;
}) {
  const [original] = useState(item);
  const [base] = useState(initialBase);
  const [text, setText] = useState(original.text);
  const [image, setImage] = useState<File | null | undefined>();
  const [audio, setAudio] = useState<File | null | undefined>();
  const [strokes, setStrokes] = useState(original.strokes ?? []);
  const [brush, setBrush] = useState(defaultBrush);
  const gesturePoints = useRef<[number, number][]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [background, setBackground] = useState<HTMLImageElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const baseUrl = useMediaUrl(base);
  useEffect(() => {
    if (!baseUrl) return;
    let live = true;
    const image = new Image();
    image.onload = () => {
      if (live) setBackground(image);
    };
    image.onerror = () => {
      if (live) setError("The original drawing could not be loaded.");
    };
    image.src = baseUrl;
    return () => {
      live = false;
    };
  }, [baseUrl]);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !background) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(background, 0, 0);
    for (const tag of feedbackFrameTags(original)) paintFrameTag(ctx, tag);
    paintStrokes(ctx, strokes);
  }, [background, original, strokes]);
  function point(event: PointerEvent<HTMLCanvasElement>): [number, number] {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
      Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
    ];
  }
  const drawingChanged =
    JSON.stringify(strokes) !== JSON.stringify(original.strokes ?? []);
  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    let stored: string[] = [];
    try {
      const changes: FeedbackContent = { text: text.trim() };
      const blobs: Blob[] = [];
      const mediaFields: ("audio" | "image")[] = [];
      if (drawingChanged && base && canvas.current) {
        blobs.push(await png(canvas.current));
        mediaFields.push("image");
        changes.strokes = strokes;
        changes.frameImage = base;
        if (!original.frameImage) changes.hasBakedAnnotations = true;
      }
      for (const [field, file] of [
        ["image", image],
        ["audio", audio],
      ] as const) {
        if (file === null) changes[field] = undefined;
        if (file) {
          if (!file.type.startsWith(`${field}/`))
            throw new Error(`Choose an ${field} file.`);
          blobs.push(file);
          mediaFields.push(field);
        }
      }
      if (blobs.length) stored = await saveMediaBatch(blobs);
      mediaFields.forEach((field, i) => {
        changes[field] = stored[i];
      });
      const accepted = edit(
        "Feedback edited",
        `Edited feedback on ${clipName}`,
        (draft) => {
          const index = draft.feedback.findIndex((f) => f.id === original.id);
          if (index < 0)
            throw new Error("This feedback is no longer available.");
          draft.feedback[index] = editPublishedFeedback(
            draft.feedback[index],
            original,
            changes,
          );
        },
        false,
        original.clipId,
        original.id,
      );
      if (!accepted)
        throw new Error(
          "Your access changed before the feedback could be saved.",
        );
      close();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The feedback could not be saved.",
      );
      await discardMediaBatch(stored);
    } finally {
      setSaving(false);
    }
  }
  return (
    <fieldset className="rv-composer rv-published-editor" disabled={saving}>
      <textarea
        aria-label="Edit feedback text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={3}
      />
      {base ? (
        <>
          <BrushControls brush={brush} change={setBrush} />
          <canvas
            ref={canvas}
            width={background?.naturalWidth ?? 1}
            height={background?.naturalHeight ?? 1}
            aria-label="Edit drawing"
            style={{
              touchAction: "none",
              width: "100%",
              display: background ? "block" : "none",
            }}
            onPointerDown={(event) => {
              if (
                !background ||
                saving ||
                pointer.current !== null ||
                event.button !== 0
              )
                return;
              if (brush.shape === "text") {
                if (!brush.text?.trim()) {
                  setError(
                    "Type text in the toolbar, then click the image to place it.",
                  );
                  return;
                }
                setError("");
                setStrokes((values) => [
                  ...values,
                  {
                    id: crypto.randomUUID(),
                    points: [point(event)],
                    ...brush,
                    text: brush.text!.trim().slice(0, 240),
                  },
                ]);
                return;
              }
              pointer.current = event.pointerId;
              event.currentTarget.setPointerCapture(event.pointerId);
              const stroke: FrameStroke = {
                id: crypto.randomUUID(),
                points: [point(event)],
                ...brush,
              };
              gesturePoints.current = stroke.points;
              setStrokes((values) => [...values, stroke]);
            }}
            onPointerMove={(event) => {
              if (event.pointerId !== pointer.current || saving) return;
              const next = point(event);
              gesturePoints.current = [...gesturePoints.current, next];
              setStrokes((values) => {
                const last = values.at(-1);
                return last
                  ? [
                      ...values.slice(0, -1),
                      {
                        ...last,
                        points: shapedPoints(
                          gesturePoints.current,
                          brush.shape,
                          (background?.naturalWidth ?? 1) /
                            (background?.naturalHeight ?? 1),
                        ),
                      },
                    ]
                  : values;
              });
            }}
            onLostPointerCapture={() => {
              pointer.current = null;
            }}
          />
          <button
            type="button"
            disabled={!background || !strokes.length}
            onClick={() => setStrokes((values) => values.slice(0, -1))}
          >
            Remove last stroke
          </button>
        </>
      ) : (
        <label>
          Image attachment
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setImage(e.target.files?.[0])}
          />
        </label>
      )}
      {!base && (image || (image !== null && original.image)) && (
        <button type="button" onClick={() => setImage(null)}>
          Remove image
        </button>
      )}
      {original.kind === "voice" && (
        <>
          <label>
            Voice attachment
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => setAudio(e.target.files?.[0])}
            />
          </label>
          {(audio || (audio !== null && original.audio)) && (
            <button type="button" onClick={() => setAudio(null)}>
              Remove audio
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="rv-compose-actions">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="rv-primary"
          disabled={
            !text.trim() &&
            !(image === undefined ? original.image : image) &&
            !(audio === undefined ? original.audio : audio)
          }
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </fieldset>
  );
}
