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
  define: { "process.env.NODE_ENV": '"production"' },
  jsx: "automatic",
});
await import("./creative/build.mjs");
await import("./studio/build.mjs");
