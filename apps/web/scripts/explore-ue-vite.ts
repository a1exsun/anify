import type { Connect, Plugin } from "vite";

import { isLoginPath, parseUeSceneUrl } from "../src/explore-ue/config.ts";
import { parseGameOrigins } from "../src/game-host/contract.ts";

const ISOLATION_HEADERS = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export function ueOrigins(sceneUrl: string | undefined): string[] {
  const url = parseUeSceneUrl(sceneUrl);
  return url ? [new URL(url).origin] : [];
}

/**
 * Isolates every document except the login pages, so that the UE frame can use shared memory. Local servers send the
 * headers directly; a build writes the `_headers` file that Workers static assets apply.
 */
export function isolatedDocumentsPlugin(sceneUrl: string | undefined, gameOrigins: string | undefined): Plugin {
  const scenes = ueOrigins(sceneUrl);
  if (scenes.length === 0) return { name: "isolated-documents" };

  // Narrows the shared policy of index.html: the app never frames the sign-in origin, and the login page frames nothing else.
  const headers = {
    ...ISOLATION_HEADERS,
    "Content-Security-Policy": `frame-src ${[...parseGameOrigins(gameOrigins, ""), ...scenes].join(" ")}`,
  };
  const isolate: Connect.NextHandleFunction = (request, response, next) => {
    if (!isLoginPath(new URL(request.url ?? "/", "http://localhost").pathname)) {
      for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
    }
    next();
  };
  return {
    name: "isolated-documents",
    configureServer: (server) => void server.middlewares.use(isolate),
    configurePreviewServer: (server) => void server.middlewares.use(isolate),
    generateBundle() {
      const rules = [
        ["/*", ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)],
        ...["/login", "/login/*", "/register", "/register/*"].map((path) => [path, ...Object.keys(headers).map((name) => `! ${name}`)]),
      ];
      this.emitFile({ type: "asset", fileName: "_headers", source: `${rules.map((rule) => rule.join("\n  ")).join("\n")}\n` });
    },
  };
}
