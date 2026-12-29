// Generate the Node-only preview without opening a local store.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../portal/", import.meta.url));
process.env.PORTAL_BUILD = "prebuilt";
await import("../portal/build.mjs");
for (const protectedMode of [false, true]) {
  const outfile = protectedMode ? "protected.mjs" : "preview.mjs";
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["server.mjs"],
    outfile,
    banner: protectedMode
      ? {
          js: 'if(!["staging","production"].includes(process.env.PORTAL_MODE))throw Error("Choose staging or production explicitly.")',
        }
      : {},
    platform: "node",
    target: "node24",
    format: "esm",
    bundle: true,
    metafile: true,
    define: {
      ...(!protectedMode ? { "process.env.PORTAL_MODE": '"preview"' } : {}),
      "process.env.PORTAL_PREBUILT": '"1"',
      "process.env.PORTAL_BUILD": '"prebuilt"',
    },
  });
  const external = result.metafile.outputs[outfile].imports.filter(
    (dep) => !dep.path.startsWith("node:"),
  );
  if (external.length)
    throw Error("Unexpected external libraries: " + JSON.stringify(external));
}
console.log("Start the prebuilt preview with node portal/preview.mjs");
