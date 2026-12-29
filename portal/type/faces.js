/// <reference path="./fonts.d.ts" />
// Latin variable fonts distributed by Fontsource. See the accompanying SIL open font licenses.
// Import bytes in the frontend bundle to keep the Portal's existing same-origin font policy.
import dm from "./dm-sans.woff2" with { type: "bytes" };
import jakarta from "./plus-jakarta-sans.woff2" with { type: "bytes" };
export const fonts = [
  new FontFace("DM Sans", dm, { weight: "100 1000", display: "swap" }),
  new FontFace("Plus Jakarta Sans", jakarta, {
    weight: "200 800",
    display: "swap",
  }),
];
