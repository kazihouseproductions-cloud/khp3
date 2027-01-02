// Build just the authenticated client. The historical preview and its fixtures have no place in this graph.
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { relative, resolve, matchesGlob } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = resolve(root, process.env.KHP_PORTAL_OUT || "backend/static");
await mkdir(out, { recursive: true });
const { metafile, outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: {
    main: "portal/connected/entry.jsx",
    writer: "portal/connected/native/writer.tsx",
    pdf: "portal/studio/source/src/pdf/pdf.min.mjs",
    pdfworker: "portal/studio/source/src/pdf/pdf.worker.min.mjs",
    flow: "portal/connected/native/flow.tsx",
    // Use the installed classic worker. No dynamic blob: script permission
    // or external CDN is needed in the authenticated editor.
    encoder: resolve(createRequire(resolve(root,"portal/package.json")).resolve("mediabunny"),"../mediabunny.worker.js"),
  },
  define: { "process.env.KHP_AUTH": "true", "process.env.NODE_ENV": '"production"' },
  outdir: resolve(out, "assets"),
  write: false,
  bundle: true,
  jsx: "automatic",
  entryNames: "[name]-[hash]",
  assetNames: "[name]-[hash]",
  minify: true,
  metafile: true,
  format: "esm",
  plugins: [
    {
      name: "portal-font",
      setup(builder) {
        builder.onResolve({filter:/^@khp\/platform\//}, () => ({
          path:resolve(root,"portal/connected/native/flow-services.ts")
        }));
        builder.onResolve({filter:/^\.\/(sync|device|seed)$/}, args => {
          if (/[/\\]modules[/\\]writer[/\\]app[/\\]/.test(args.importer))
            return {path:resolve(root,"portal/connected/native/writer-services.ts")};
        });
        builder.onResolve({filter:/^\/type\/(?:noto-sans-)?bengali-(?:bold|regular)\.ttf$/},
          args => ({path:resolve(root,"portal/studio/source/modules",args.path.slice(1))}));
        // Preview-only imports must disappear at compile time. If a reference
        // survives tree shaking the external-import check below rejects it.
        builder.onResolve({ filter: /\/(?:seed\.mjs|frontend-projection\.mjs|qboard-store\.mjs|module-store|project-create|ai-client\.mjs)$/ },
          args => ({ path: args.path, external: true, sideEffects: false }));
        builder.onResolve({ filter: /^\/(?:inter|fonts\/InterVariable)\.woff2$/ }, () => ({
          path: resolve(
            root,
            "portal/media/files/inter-latin-wght-normal.woff2",
          ),
        }));
      },
    },
  ],
  loader: { ".woff2": "file", ".ttf": "file" },
});
if (
  Object.values(metafile.outputs).some((output) =>
    output.imports.some((i) => i.external && !(i.kind === "url-token" && i.path.startsWith("data:image/svg+xml,"))),
  )
)
  throw Error("Unexpected imports: " + Object.values(metafile.outputs).flatMap(o => o.imports.filter(i => i.external).map(i => i.path)).join(", "));
const includes = process.argv.includes("--check-inputs")
  ? (
      await readFile(
        resolve(root, "deploy/khp3/Dockerfile.dockerignore"),
        "utf8",
      )
    )
      .split(/\r?\n/)
      .filter((line) => line.startsWith("!"))
      .map((line) => line.slice(1))
  : null;
const missing = [];
for (const input of Object.keys(metafile.inputs)) {
  if (
    includes &&
    input.startsWith("portal/") &&
    !/^portal\/node_modules\/(yjs|lib0|fflate|mediabunny|isomorphic\.js)\//.test(input) &&
    !includes.some((pattern) => matchesGlob(input, pattern))
  )
    missing.push(input);
  if (
    /^portal\/(?:studio\/source\/modules\/writer\/app\/(?:seed|sync|device|cloudJournal)\.ts|connected\/(?:main\.jsx|portal\.css)|seed\.mjs|(?:production-)?examples\.mjs|demo-|ai-demo|browser-|server\.mjs|preview\.mjs|frontend-tests\/)/.test(
      input,
    )
  )
    throw Error("Unexpected reference dependency " + input);
}
if (missing.length) throw Error("Missing from protected Docker build " + missing.join(", "));
// Verify emitted code as well as the dependency graph. Preview-only branches
// inside shared JSX must be gone before the entry point is published.
const outputPaths = Object.keys(metafile.outputs);
const emitted = new Map(outputFiles.map(f => [resolve(f.path),f]));
for (const path of outputPaths) {
  if (!/\.(?:js|css|woff2|ttf)$/.test(path)) throw Error("Unexpected protected asset " + path);
  if (/\.(?:woff2|ttf)$/.test(path)) continue;
  const source = emitted.get(resolve(root, path)).text;
  // A minified ternary such as `condition?as===null:other` can contain
  // the same characters as the Preview account query parameter.
  const previewMarker = /\?as=(?!==)|X-Portal-Action|\/api\/studio|\/api\/download|\/studio-api|\/reader-review|khp-last-account|Earlier edits are available in this tab|Switch demo profile|Choose a sample account|alif\.blend|Tariq Hasan|Nadia Tariq|Demo answers use sample records|\/spin\.mp4/.exec(source);
  if (previewMarker)
    throw Error("Preview material in protected asset " + path + " (" + previewMarker[0] + ")");
}
const asset = (ext, key = "main") =>
  relative(
    out,
    resolve(
      root,
      Object.keys(metafile.outputs).find((p) => p.endsWith(ext) && (ext === ".woff2" || /[\\/]/.test(p) && p.split(/[\\/]/).at(-1).startsWith(key + "-"))),
    ),
  ).replaceAll("\\", "/");
// A template keeps editor scripts and styles inert until an authorized
// document opens. FastAPI serves only the current shell's referenced assets.
const frame = key => '<template id="khp-' + key + '"><link rel="stylesheet" href="/' +
  asset(".css", key) + '"><script type="module" src="/' + asset(".js",key) + '"></script></template>';
const fonts = outputPaths.filter(p=>p.endsWith(".ttf")).map(p =>
  '<link href="/' + relative(out,resolve(root,p)).replaceAll("\\","/") + '" rel="alternate" type="font/ttf">').join("");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>KHP Portal</title><link rel="icon" href="data:,"><link rel="preload" href="/${asset(".woff2")}" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/${asset(".css")}"></head>
<body><div id="root"></div>${frame("writer")}${frame("flow")}<template id="khp-pdf"><link href="/${asset(".js","pdf")}"><link href="/${asset(".js","pdfworker")}"></template><template id="khp-encoder"><link href="/${asset(".js","encoder")}"></template><template id="khp-fonts">${fonts}</template><script type="module" src="/${asset(".js")}"></script></body></html>`;
const files = {};
for (const {path,contents} of outputFiles) {
  const name = relative(out, path).replaceAll("\\", "/");
  if (!/^assets\/[A-Za-z0-9_-]+\.(?:js|css|woff2|ttf)$/.test(name) || !html.includes('"/' + name + '"'))
    throw Error("Asset is missing from the Portal shell: " + name);
  files[name] = createHash("sha256").update(contents).digest("hex");
}
await mkdir(resolve(out, "assets"), {recursive:true});
for (const file of outputFiles) await writeFile(file.path, file.contents);
files["index.html"] = createHash("sha256").update(html).digest("hex");
await writeFile(resolve(out,"manifest.json"), JSON.stringify({entry:"portal/connected/entry.jsx",files}, null, 2) + "\n");
await writeFile(resolve(out, "index.html"), html);
console.log("Authenticated Portal built in", out);
