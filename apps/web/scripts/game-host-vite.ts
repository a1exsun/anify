import type { Plugin } from "vite";

import { parseGameOrigins } from "../src/game-host/contract.ts";

// Firebase sign-in opens a hidden frame on the authDomain configured in src/firebase.ts.
const FIREBASE_AUTH_ORIGIN = "https://anify-oiy-ai.firebaseapp.com";

// Engine links its media here unless a deployment sets another ANIFY_MEDIA_ORIGIN.
const PREVIEW_ENGINE = "https://api.preview.anify.ai";

/**
 * The policy of every document: what it may frame, including later navigations inside the game frame, and where its
 * pictures, music and videos may come from. World and GM texts name such addresses, and each request reveals the player.
 */
export function pagePolicyPlugin({ frameOrigins, mediaOrigin, avatarBucket }: {
  frameOrigins?: string; mediaOrigin?: string; avatarBucket?: string;
}): Plugin {
  const frames = parseGameOrigins(frameOrigins, "");
  const media = ["'self'", "data:", "blob:", new URL(mediaOrigin?.trim() || PREVIEW_ENGINE).origin];
  // Uploaded avatars, then the pictures of Google accounts.
  const avatars = [`https://firebasestorage.googleapis.com/v0/b/${avatarBucket}/`, "https://lh3.googleusercontent.com"];
  const policy = [
    ...(frames.length ? [["frame-src", FIREBASE_AUTH_ORIGIN, ...frames]] : []),
    ["img-src", ...media, ...avatars],
    ["media-src", ...media],
  ];
  return {
    name: "page-policy",
    transformIndexHtml: () => [{
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: policy.map((directive) => directive.join(" ")).join("; ") },
      injectTo: "head-prepend",
    }],
  };
}
