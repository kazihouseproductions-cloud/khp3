import { useState } from "react";
import { Share2 } from "lucide-react";
function LinkButton() {
  const [label, set] = useState("Copy link");
  return (
    <button
      className="sf-portal-link"
      type="button"
      title={label}
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(
            parent.location.origin +
              parent.location.pathname +
              parent.location.hash,
          );
          set("Copied");
        } catch {
          set("Copy the address from the browser");
        }
      }}
    >
      <Share2 size={16} />
      {label}
    </button>
  );
}
export function PortalReturn() {
  return <LinkButton />;
}
export function ShareBoardDialog({ people, title, onClose }) {
  return (
    <div className="portalSharing">
      <section>
        <h3>{title}</h3>
        <p>Access follows project membership.</p>
        <p>{people.map((p) => p.name).join(", ")}</p>
        <LinkButton />
        <button onClick={onClose}>Close</button>
      </section>
    </div>
  );
}
