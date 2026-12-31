import "./editor.css";

// Keep bookmarks and pinned moments working without mounting a second editor.
async function openModule() {
  const query = new URLSearchParams(location.search);
  const as = query.get("as");
  const response = await fetch("/canvas?" + query);
  if (!response.ok) throw Error("This project file is unavailable.");
  const { board } = await response.json();
  const parts = [board.type, board.project, board.id];
  if (board.type === "Moodboard") {
    const card = query.get("image") || query.get("card");
    if (card) parts.push(card);
  } else if (board.type === "SceneFlow") {
    const shot = board.shots?.find((s) => s.clip === query.get("clip"));
    const at = query.get("at") ?? shot?.start;
    if (at != null || query.has("feedback")) parts.push(at ?? "0");
    if (query.has("feedback")) parts.push(query.get("feedback"));
  } else throw Error("This project file is unavailable.");
  const url = new URL("/", location.origin);
  if (as) url.searchParams.set("as", as);
  url.hash = "/" + parts.map(encodeURIComponent).join("/");
  location.replace(url.href);
}
if (new URLSearchParams(location.search).get("canvasEditor") !== "1")
  openModule().catch(() => {
    const root = document.getElementById("editor");
    const back = document.createElement("a");
    const projects = new URL("/", location.origin);
    const viewer = new URLSearchParams(location.search).get("as");
    if (viewer) projects.searchParams.set("as", viewer);
    projects.hash = "/Projects";
    back.href = projects.href;
    back.textContent = "Open projects";
    root.setAttribute("role", "alert");
    root.append("Unable to open this file. ", back);
  });
