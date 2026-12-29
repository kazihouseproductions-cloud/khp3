import { useEffect, useRef, useState } from "react";
import { RotateCcw, ThumbsUp, X } from "lucide-react";
import type { Clip, ReviewStatus } from "../project/types";
import { shotCode } from "../project/workflow";

export default function ReviewDecision({
  clip,
  decision,
  close,
  save,
}: {
  clip: Clip;
  decision: "approve" | "return";
  close: () => void;
  save: (status: ReviewStatus, comment: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [comment, setComment] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="sf-studio-dialog" onCancel={close}>
      <header>
        <span>
          {decision === "approve" ? (
            <ThumbsUp size={18} />
          ) : (
            <RotateCcw size={18} />
          )}
          <h2>
            {decision === "approve" ? "Approve" : "Return"} shot{" "}
            {shotCode(clip.name).label}
          </h2>
        </span>
        <button
          type="button"
          onClick={close}
          aria-label="Close review decision"
        >
          <X size={18} />
        </button>
      </header>
      <p className="sf-form-hint">
        {decision === "approve"
          ? "The version will be marked Approved. You can include a note for the artist."
          : "The version will return to In progress. Describe what needs another pass."}
      </p>
      <label className="sf-form-label">
        {decision === "approve" ? "Comment (optional)" : "What needs changing?"}
        <textarea
          autoFocus
          rows={4}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={
            decision === "approve"
              ? "Looks good. Thank you!"
              : "Describe the change…"
          }
        />
      </label>
      <footer>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="sf-primary"
          disabled={decision === "return" && !comment.trim()}
          onClick={() =>
            save(
              decision === "approve" ? "approved" : "pending",
              comment.trim(),
            )
          }
        >
          {decision === "approve" ? "Approve version" : "Return with feedback"}
        </button>
      </footer>
    </dialog>
  );
}
