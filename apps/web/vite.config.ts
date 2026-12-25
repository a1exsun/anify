import fs from "fs";
import path from "path";
import { Readable } from "node:stream";

import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

import { isolatedDocumentsPlugin, ueOrigins } from "./scripts/explore-ue-vite.ts";
import { gameFrameSourcePlugin } from "./scripts/game-host-vite.ts";
import { GALLERY_VIDEO_PATH, serveGalleryVideo } from "./server/gallery-media.ts";

// Plugin to inject DecompressionStream polyfill into @sparkjsdev/spark worker code
// This is needed for iOS 15 Safari compatibility
function sparkPolyfillPlugin(): Plugin {
  // Read the polyfill code (UMD version works in worker context)
  let polyfillCode = "";

  return {
    configResolved() {
      // Load polyfill code once
      const polyfillPath = path.resolve(__dirname, "node_modules/compression-streams-polyfill/umd/index.js");

      polyfillCode = fs.readFileSync(polyfillPath, "utf-8");
      // Escape for string literal insertion (single quotes and backslashes)
      polyfillCode = polyfillCode.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n");
    },
    enforce: "pre",
    name: "spark-polyfill",
    transform(code, id) {
      // Only transform @sparkjsdev/spark module files
      if (id.includes("@sparkjsdev/spark")) {
        // Find the worker content string and inject polyfill at the beginning
        // The worker code starts with: const jsContent = '(function() {...
        if (code.includes("const jsContent = '")) {
          // Match pattern: const jsContent = '(function() {
          // The polyfill needs to be injected after the IIFE opening brace
          const modifiedCode = code.replace(
            /(const jsContent = '\(function\(\)\s*\{\\n\s*"use strict";)/g,
            `$1${polyfillCode};`,
          );

          if (modifiedCode !== code) {
            return { code: modifiedCode, map: null };
          }

          // Try alternate pattern for different formatting
          const altCode = code.replace(
            `const jsContent = '(function() {\\n  "use strict";`,
            `const jsContent = '(function() {\\n  ${polyfillCode};\\n  "use strict";`,
          );

          if (altCode !== code) {
            return { code: altCode, map: null };
          }
        }
      }

      return null;
    },
  };
}

function codexShellDevProxyPlugin(target: string): Plugin {
  return {
    name: "codex-shell-dev-proxy",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = request.url ?? "/";
        if (!url.startsWith("/api/codex")) {
          next();
          return;
        }

        try {
          const upstreamPath = url.replace(/^\/api\/codex/u, "") || "/";
          const upstreamUrl = new URL(upstreamPath, target.endsWith("/") ? target : `${target}/`);
          const body = await readNodeRequestBody(request);
          const upstreamResponse = await fetch(upstreamUrl, {
            method: request.method,
            headers: proxyHeaders(request.headers),
            body,
          });
          await writeStreamingWebResponse(response, upstreamResponse);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

const WORKER_DEV_PROXY_PATHS = new Set([
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource/mcp",
  "/mcp",
  "/oauth/authorize/complete",
  "/oauth/register",
  "/token",
]);

function workerDevProxyPlugin(target: string): Plugin {
  return {
    name: "worker-dev-proxy",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = request.url ?? "/";
        const pathname = new URL(url, "http://localhost").pathname;
        if (!WORKER_DEV_PROXY_PATHS.has(pathname)) {
          next();
          return;
        }

        try {
          const localOrigin = localWorkerOrigin(request);
          const upstreamResource = new URL("/mcp", target).toString();
          const upstreamUrl = new URL(url, target.endsWith("/") ? target : `${target}/`);
          remapWorkerResource(upstreamUrl.searchParams, localOrigin, upstreamResource);
          const body = remapWorkerTokenBody(
            pathname,
            await readNodeRequestBody(request),
            localOrigin,
            upstreamResource,
          );
          const upstreamResponse = await fetch(upstreamUrl, {
            method: request.method,
            headers: proxyHeaders(request.headers),
            body,
            redirect: "manual",
          });
          const localizedResponse = await localizeWorkerMetadata(request, pathname, upstreamResponse);
          await writeStreamingWebResponse(response, localizedResponse);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

function galleryVideoDevPlugin(): Plugin {
  return {
    name: "gallery-video-dev",
    configureServer(server) {
      server.middlewares.use(GALLERY_VIDEO_PATH, (request, response, next) => {
        serveGalleryVideo(new Request("http://localhost", { method: request.method, headers: proxyHeaders(request.headers) }))
          .then((result) => writeStreamingWebResponse(response, result))
          .catch(next);
      });
    },
  };
}

function localWorkerOrigin(request: import("node:http").IncomingMessage): string {
  const host = request.headers.host;
  if (!host) {
    throw new Error("Worker development proxy requires the local request host.");
  }
  return `http://${host}`;
}

function remapWorkerResource(
  params: URLSearchParams,
  localOrigin: string,
  upstreamResource: string,
): void {
  if (params.get("resource") === `${localOrigin}/mcp`) {
    params.set("resource", upstreamResource);
  }
}

function remapWorkerTokenBody(
  pathname: string,
  body: Uint8Array | undefined,
  localOrigin: string,
  upstreamResource: string,
): Uint8Array | undefined {
  if (pathname !== "/token" || !body) {
    return body;
  }
  const params = new URLSearchParams(new TextDecoder().decode(body));
  remapWorkerResource(params, localOrigin, upstreamResource);
  return new TextEncoder().encode(params.toString());
}

async function localizeWorkerMetadata(
  request: import("node:http").IncomingMessage,
  pathname: string,
  response: Response,
): Promise<Response> {
  if (!pathname.startsWith("/.well-known/") || !response.ok) {
    return response;
  }

  const origin = localWorkerOrigin(request);
  const payload = await response.json() as Record<string, unknown>;

  if (pathname === "/.well-known/oauth-protected-resource/mcp") {
    payload.resource = `${origin}/mcp`;
    payload.authorization_servers = [origin];
  } else {
    payload.issuer = origin;
    payload.authorization_endpoint = `${origin}/authorize`;
    payload.token_endpoint = `${origin}/token`;
    payload.registration_endpoint = `${origin}/oauth/register`;
    payload.revocation_endpoint = `${origin}/token`;
  }

  return Response.json(payload, {
    status: response.status,
    headers: response.headers,
  });
}

function proxyHeaders(headers: import("node:http").IncomingHttpHeaders): Headers {
  const forwarded = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (shouldDropProxyHeader(name) || name.toLowerCase() === "host") {
      continue;
    }
    if (Array.isArray(value)) {
      forwarded.set(name, value.join(", "));
    } else if (value !== undefined) {
      forwarded.set(name, value);
    }
  }
  return forwarded;
}

function shouldDropProxyHeader(name: string): boolean {
  return (
    name.startsWith(":") ||
    /^(connection|content-encoding|content-length|keep-alive|proxy-authenticate|proxy-authorization|te|trailer|transfer-encoding|upgrade)$/iu.test(
      name,
    )
  );
}

async function readNodeRequestBody(request: import("node:http").IncomingMessage): Promise<Uint8Array | undefined> {
  if (request.method === "GET" || request.method === "HEAD") {
    return undefined;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function writeStreamingWebResponse(
  response: import("node:http").ServerResponse,
  webResponse: Response,
): Promise<void> {
  response.statusCode = webResponse.status;
  webResponse.headers.forEach((value, name) => {
    if (!shouldDropProxyHeader(name)) {
      response.setHeader(name, value);
    }
  });
  if (!webResponse.body) {
    response.end();
    return;
  }
  const body = webResponse.body;

  await new Promise<void>((resolve, reject) => {
    Readable.from(readWebStream(body))
      .once("error", reject)
      .once("end", resolve)
      .pipe(response);
  });
}

async function* readWebStream(stream: globalThis.ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  if (command === "build") {
    const firebase = loadEnv(mode, process.cwd(), "VITE_FIREBASE_");
    const missing = ["API_KEY", "APP_ID", "AUTH_DOMAIN", "MESSAGING_SENDER_ID", "PROJECT_ID", "STORAGE_BUCKET"]
      .map((name) => `VITE_FIREBASE_${name}`).filter((name) => !firebase[name]?.trim());
    if (missing.length > 0) throw new Error(`Missing build variables: ${missing.join(", ")}`);
  }
  const env = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");
  const enableRouteGeneration = process.env.TSR_ENABLE_ROUTE_GENERATION !== "false";
const engineProxyTarget = env.VITE_DEV_PROXY_TARGET?.trim() || "http://localhost:18787";
  const codexShellProxyTarget = env.VITE_CODEX_SHELL_PROXY_TARGET?.trim() || "http://127.0.0.1:28787";
  const webWorkerProxyTarget = env.VITE_WEB_WORKER_PROXY_TARGET?.trim()
    || "https://anify-web-preview.xsun.workers.dev";

  return {
    optimizeDeps: {
      // Exclude spark so our transform plugin can modify it
      exclude: ["@sparkjsdev/spark"],
    },
    plugins: [
      sparkPolyfillPlugin(),
      // Only the frame policy lists UE. The game host keeps trusting VITE_GAME_ORIGINS alone.
      gameFrameSourcePlugin([env.VITE_GAME_ORIGINS, ...ueOrigins(env.VITE_UE_SCENE_URL)].join(",")),
      isolatedDocumentsPlugin(env.VITE_UE_SCENE_URL, env.VITE_GAME_ORIGINS),
      galleryVideoDevPlugin(),
      codexShellDevProxyPlugin(codexShellProxyTarget),
      workerDevProxyPlugin(webWorkerProxyTarget),
      tanstackRouter({
        enableRouteGeneration,
        autoCodeSplitting: true,
      }),
      react(),
      VitePWA({
        injectRegister: false,
        includeAssets: [
          "icons/apple-touch-icon.png",
          "icons/favicon-16x16.png",
          "icons/favicon-32x32.png",
        ],
        manifest: {
          name: "Anify",
          short_name: "Anify",
          description: "An AI companion app and AI-driven adventure game.",
          start_url: "/",
          scope: "/",
          display: "standalone",
          background_color: "#f4f6fb",
          theme_color: "#10131a",
          icons: [
            {
              src: "/icons/icon-192x192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icons/icon-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icons/icon-maskable-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        registerType: "autoUpdate",
        workbox: {
          // Registration is app-owned, so the plugin does not apply its
          // autoUpdate defaults. Activate and claim clients explicitly.
          skipWaiting: true,
          clientsClaim: true,
          // The cached page carries the isolation headers, and sign-in needs the login page without them.
          navigateFallbackDenylist: [/^\/(login|register)([/?]|$)/],
          globIgnores: ["**/assets/characters/**"],
          globPatterns: ["**/*.{js,css,html,ico,png,svg,jpg,jpeg,webp,woff2}"],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        },
      }),
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      allowedHosts: true as const,
      proxy: {
        "/api": {
          target: engineProxyTarget,
          changeOrigin: true,
          ws: true,
        },
        "/r2": {
          target: engineProxyTarget,
          changeOrigin: true,
          secure: true,
        },
        "/health": {
          target: engineProxyTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
