import type { Plugin } from "vite";

import { parseGameOrigins } from "../src/game-host/contract.ts";

// Firebase sign-in opens a hidden frame on the authDomain configured in src/firebase.ts.
const FIREBASE_AUTH_ORIGIN = "https://anify-oiy-ai.firebaseapp.com";

/** Limits what the page may frame, including later navigations inside the game frame. */
export function gameFrameSourcePlugin(gameOrigins: string | undefined): Plugin {
  const origins = parseGameOrigins(gameOrigins, "");
  return {
    name: "game-frame-source",
    transformIndexHtml: () => origins.length ? [{
      tag: "meta",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: `frame-src ${[FIREBASE_AUTH_ORIGIN, ...origins].join(" ")}`,
      },
      injectTo: "head-prepend",
    }] : [],
  };
}
