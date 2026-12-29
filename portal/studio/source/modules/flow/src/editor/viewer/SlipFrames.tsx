import { timecode } from "../project/types";
import type { SlipPreview } from "../timeline/SlipClip";
import SourceFrameVideo from "./SourceFrameVideo";
import "./slipFrames.css";

function SourceFrame({
  label,
  time,
  mediaId,
}: {
  label: string;
  time: number;
  mediaId: string;
}) {
  return (
    <figure>
      <div className="sf-slip-image">
        <SourceFrameVideo
          key={mediaId}
          mediaId={mediaId}
          time={time}
          label={label}
        />
      </div>
      <figcaption>
        {label} <span>{timecode(time)}</span>
      </figcaption>
    </figure>
  );
}

export default function SlipFrames({ preview }: { preview: SlipPreview }) {
  return (
    <section className="sf-slip-frames" aria-label="Slip frame preview">
      <SourceFrame
        label="First frame"
        time={preview.offset}
        mediaId={preview.mediaId}
      />
      <SourceFrame
        label="Last frame"
        time={preview.lastFrameTime}
        mediaId={preview.mediaId}
      />
    </section>
  );
}
