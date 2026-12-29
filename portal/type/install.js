// Keep document text, canvas content and user-selected typefaces under editor control.
if (typeof FontFace !== "undefined" && "fromBase64" in Uint8Array) {
  import("./faces.js")
    .then(({ fonts }) => {
      const seen = new WeakSet();
      function install(doc) {
        if (!doc || seen.has(doc)) return;
        seen.add(doc);
        // A standalone Studio frame can also load this installer through its own shell.
        const registered = new Set(
          Array.from(doc.fonts, (font) => font.family),
        );
        for (const font of fonts) {
          if (!registered.has(font.family)) doc.fonts.add(font);
        }
        const child = (frame) => {
          if (
            frame.matches(
              "iframe.khEditor, iframe.moduleStudio, #qbCanvas iframe, iframe.creativeFrame",
            ) &&
            frame.contentDocument
          )
            install(frame.contentDocument);
        };
        doc.addEventListener(
          "load",
          (e) => {
            if (e.target instanceof doc.defaultView.HTMLIFrameElement)
              child(e.target);
          },
          true,
        );
        doc.querySelectorAll("iframe").forEach(child);
      }
      install(document);
    })
    .catch(() => {}); // Inter is the bundled fallback.
}
