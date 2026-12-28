import type { Plugin } from "vite";

/**
 * The policy of every document: what it may frame, including later navigations inside the game frame, and where its
 * pictures, music and videos may come from. World and GM texts name such addresses, and each request reveals the player.
 */
export function pagePolicyPlugin({ frameOrigins: frames, authDomain, mediaOrigin, avatarBucket, studioOrigin }: {
  frameOrigins: string[]; authDomain: string; mediaOrigin: string; avatarBucket: string; studioOrigin: string;
}): Plugin {
  const media = ["'self'", "data:", "blob:", mediaOrigin];
  // Uploaded avatars, then the pictures of Google accounts.
  const avatars = [`https://firebasestorage.googleapis.com/v0/b/${avatarBucket}/`, "https://lh3.googleusercontent.com"];
  // The covers of the rooms and worlds and the portraits of the characters that the player is still making.
  const drafts = [`${studioOrigin}/room/`, `${studioOrigin}/world/`, `${studioOrigin}/character/`];
  const policy = (local: boolean) => [
    // Firebase sign-in opens a hidden frame on its own domain. The debug panel of the local start frames the page itself.
    ...(frames.length ? [["frame-src", ...(local ? ["'self'"] : []), `https://${authDomain}`, ...frames]] : []),
    ["img-src", ...media, ...avatars, ...drafts],
    ["media-src", ...media],
  ];
  return {
    name: "page-policy",
    transformIndexHtml: (_html, context) => [{
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: policy(Boolean(context?.server)).map((directive) => directive.join(" ")).join("; ") },
      injectTo: "head-prepend",
    }],
  };
}
