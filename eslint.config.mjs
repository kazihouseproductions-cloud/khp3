import globals from "globals";

// The Studio host shares its lexical scope with the v72 sources. Check their combined output.
export default [
  {
    ignores: [
      "portal/preview.mjs",
      "portal/protected.mjs",
      "portal/prebuilt/*",
      "!portal/prebuilt/studio.js",
      "portal/dist/**",
      "portal/studio/source/**",
    ],
  },
  {
    files: [
      "portal/*.{jsx,mjs}",
      "portal/connected/**/*.{jsx,mjs}",
      "portal/studio/*.{jsx,mjs}",
      "portal/prebuilt/studio.js",
      "portal/creative/*.{jsx,js,mjs}",
      "scripts/portal-*.mjs",
    ],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: { "no-undef": "error" },
  },
];
