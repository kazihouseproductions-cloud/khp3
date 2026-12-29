import { shotCode } from "../project/workflow";
import { sceneColor } from "../timeline/sceneColors";

export default function ShotLabel({
  name,
  large = false,
}: {
  name: string;
  large?: boolean;
}) {
  const code = shotCode(name);
  if (!code.shot)
    return <span className="rv-scene-shot is-unnumbered">{code.label}</span>;
  return (
    <span
      className={"rv-scene-shot" + (large ? " is-large" : "")}
      aria-label={"Scene " + code.scene + ", shot " + code.shot}
    >
      <b style={{ backgroundColor: sceneColor("Scene " + code.scene, {}) }}>
        {code.scene}
      </b>
      <span>- {code.shot}</span>
    </span>
  );
}
