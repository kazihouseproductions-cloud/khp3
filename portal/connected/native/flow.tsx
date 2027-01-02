import "../../studio/source/modules/flow/main";
import "../../studio/theme.css";

// The editor uses srcdoc. Resolve the signed-in shell's hashed worker
// against the parent origin before any media work can start.
const encoder = parent.document.querySelector<HTMLTemplateElement>("#khp-encoder")
  ?.content.querySelector("link")?.getAttribute("href");
if (encoder && /^\/assets\/encoder-[A-Za-z0-9_-]+\.js$/.test(encoder)) {
  Reflect.set(globalThis, Symbol.for("mediabunny:workerUrl"), new URL(encoder, parent.location.origin).href);
}
