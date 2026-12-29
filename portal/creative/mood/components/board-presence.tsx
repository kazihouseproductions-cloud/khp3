import { Share2 } from "lucide-react";

export function BoardPresence({
  actor,
  onShare,
}: {
  actor?: { name: string; role: string };
  onShare: () => void;
}) {
  return (
    <section className="board-presence" aria-label="Current board user">
      <div className="presence-heading">
        <h2>On this board</h2>
        {actor && <span>{actor.role}</span>}
      </div>
      <div className="presence-people">
        {actor && (
          <span className="share-person-avatar" aria-hidden="true">
            {actor.name.slice(0, 1)}
          </span>
        )}
        <span>{actor ? `${actor.name} (you)` : "Waiting for Workspace identity…"}</span>
      </div>
      <button type="button" className="share-board-button" onClick={onShare}>
        <Share2 size={14} />
        <span>Share board</span>
      </button>
    </section>
  );
}
