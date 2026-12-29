// @ts-check
import { Fragment } from "react";
import { Columns3 } from "lucide-react";
import { use, Btn } from "./shared";
import { projectTrail } from "./workspace-navigation.mjs";

// Each visible segment is an independent link, including the current project.
export function ProjectLocation({ project, short = false }) {
  const { d, go } = use();
  const path = projectTrail(d.projects, project);
  return (
    <span className="projectLocation">
      {(short ? path.slice(-1) : path).map((p, i) => (
        <Fragment key={p.id}>
          {i > 0 && <span aria-hidden="true"> / </span>}
          <a
            href={"#/Projects/" + encodeURIComponent(p.id)}
            title={"Open " + p.name + " overview"}
            onClick={(e) => {
              if (
                e.button !== 0 ||
                e.altKey ||
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey
              )
                return;
              e.preventDefault();
              go("Projects", p.id);
            }}
          >
            {p.name}
          </a>
        </Fragment>
      ))}
    </span>
  );
}
export function OpenBoard({ project }) {
  const { go } = use();
  return (
    <Btn
      icon={Columns3}
      className="primary openBoard"
      onClick={() => go("Taskboard", project)}
    >
      Open board
    </Btn>
  );
}
