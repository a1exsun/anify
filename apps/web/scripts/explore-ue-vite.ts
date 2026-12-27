import type { Connect, Plugin } from "vite";

import { isLoginPath, parseUeSceneUrl } from "../src/explore-ue/config.ts";
import { parseGameOrigins } from "../src/game-host/contract.ts";

const ISOLATION_HEADERS = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

// No site shows the app in a frame, not even its own. Browsers ignore this directive in a meta tag.
const NO_EMBEDDING = "frame-ancestors 'none'";
const LOGIN_HEADERS = { "Content-Security-Policy": NO_EMBEDDING };

export function ueOrigins(sceneUrl: string | undefined): string[] {
  const url = parseUeSceneUrl(sceneUrl);
  return url ? [new URL(url).origin] : [];
}

/**
 * Forbids every site to embed a document. With a scene it also isolates every document except the login pages, so that
 * the UE frame can use shared memory. Local servers send the headers directly; a build writes the `_headers` file that
 * Workers static assets apply.
 */
export function isolatedDocumentsPlugin(sceneUrl: string | undefined, gameOrigins: string | undefined): Plugin {
  const scenes = ueOrigins(sceneUrl);
  // Narrows the shared policy of index.html: the app never frames the sign-in origin, and the login page frames nothing else.
  const headers = scenes.length === 0 ? LOGIN_HEADERS : {
    ...ISOLATION_HEADERS,
    "Content-Security-Policy": `frame-src ${[...parseGameOrigins(gameOrigins, ""), ...scenes].join(" ")}; ${NO_EMBEDDING}`,
  };
  const isolate = (local: boolean): Connect.NextHandleFunction => (request, response, next) => {
    const login = isLoginPath(new URL(request.url ?? "/", "http://localhost").pathname);
    for (const [name, value] of Object.entries(login ? LOGIN_HEADERS : headers)) {
      response.setHeader(name, local ? value.replace(NO_EMBEDDING, "frame-ancestors 'self'").replace("frame-src", "frame-src 'self'") : value);
    }
    next();
  };
  return {
    name: "isolated-documents",
    // The debug panel of the local start shows the page in a frame of its own site.
    configureServer: (server) => void server.middlewares.use(isolate(true)),
    configurePreviewServer: (server) => void server.middlewares.use(isolate(false)),
    generateBundle() {
      const lines = (values: Record<string, string>) => Object.entries(values).map(([name, value]) => `${name}: ${value}`);
      const rules = [
        ["/*", ...lines(headers)],
        ...["/login", "/login/*", "/register", "/register/*"].map((path) => [path, ...Object.keys(headers).map((name) => `! ${name}`), ...lines(LOGIN_HEADERS)]),
      ];
      this.emitFile({ type: "asset", fileName: "_headers", source: `${rules.map((rule) => rule.join("\n  ")).join("\n")}\n` });
    },
  };
}
