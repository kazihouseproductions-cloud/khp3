import { build } from "esbuild";
import { fileURLToPath } from "node:url";

// Build without starting a listener or opening a data directory.
await build({
  absWorkingDir: fileURLToPath(new URL(".", import.meta.url)),
  entryPoints: ["main.jsx"],
  inject: process.argv.includes("--web-demo") ? ["./demo-client.mjs"] : [],
  external: ["/inter.woff2"],
  bundle: true,
  outdir: process.env.PORTAL_BUILD || "dist",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"', "process.env.KHP_AUTH": "false" },
  jsx: "automatic",
});
// Importable KHP3 screen bundle. The connected workspace supplies its own
// React runtime and generated client. Keep demo injection out of this entry.
await build({
  absWorkingDir: fileURLToPath(new URL(".", import.meta.url)),
  entryPoints: ["khp3.jsx"],
  external: ["react", "react/jsx-runtime", "/inter.woff2"],
  bundle: true,
  format: "esm",
  outdir: process.env.PORTAL_BUILD || "dist",
  minify: true,
  jsx: "automatic",
});
await import("./creative/build.mjs");
await import("./studio/build.mjs");
