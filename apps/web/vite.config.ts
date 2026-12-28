import path from "path";
import { Readable } from "node:stream";

import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

import { isolatedDocumentsPlugin, ueOrigins } from "./scripts/explore-ue-vite.ts";
import { pagePolicyPlugin } from "./scripts/game-host-vite.ts";
import { noticesPlugin } from "../../scripts/notices-vite.ts";
import { parseGameOrigin } from "./src/game-host/contract.ts";

const WORKER_DEV_PROXY_PATHS = new Set([
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource/mcp",
  "/mcp",
  "/oauth/authorize/client",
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
  const settings = loadEnv(mode, import.meta.dirname);
  const missing = [
    ...["API_KEY", "APP_ID", "AUTH_DOMAIN", "MESSAGING_SENDER_ID", "PROJECT_ID", "STORAGE_BUCKET"]
      .map((name) => `VITE_FIREBASE_${name}`).filter((name) => !settings[name]?.trim()),
    ...["VITE_WEB_ORIGIN", "VITE_STUDIO_ORIGIN", "VITE_ADVENTURE_MEDIA_ORIGIN"]
      .filter((name) => !URL.canParse(settings[name]) || new URL(settings[name]).origin !== settings[name]),
  ];
  const env = loadEnv(process.env.NODE_ENV ?? "development", import.meta.dirname, "");
  // Only a server forwards requests. `node --run dev` of the repository gives it these addresses.
  if (command === "serve") missing.push(...["VITE_DEV_PROXY_TARGET", "VITE_CODEX_SHELL_PROXY_TARGET"].filter((name) => !URL.canParse(env[name])));
  if (missing.length > 0) throw new Error(`Missing or invalid variables: ${missing.join(", ")}. README.md explains them.`);
  const engineProxyTarget = env.VITE_DEV_PROXY_TARGET;
  const codexShellProxyTarget = env.VITE_CODEX_SHELL_PROXY_TARGET;
  // The gateway of `node --run dev` of the repository. No build knows it.
  const localGateway = command === "serve" ? env.VITE_AUTH_EMULATOR : undefined;
  const gameOrigin = parseGameOrigin(env.VITE_GAME_ORIGIN, "");
  const webWorkerProxyTarget = env.VITE_WEB_WORKER_PROXY_TARGET?.trim();

  return {
    cacheDir: process.env.ANIFY_VITE_CACHE_DIR,
    plugins: [
      // Only the frame policy lists UE. The game host keeps trusting VITE_GAME_ORIGIN alone.
      pagePolicyPlugin({
        frameOrigins: [gameOrigin, localGateway, ...ueOrigins(env.VITE_UE_SCENE_URL)].filter((origin) => origin != null),
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        mediaOrigin: env.VITE_ADVENTURE_MEDIA_ORIGIN,
        avatarBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
        studioOrigin: env.VITE_STUDIO_ORIGIN,
      }),
      isolatedDocumentsPlugin(env.VITE_UE_SCENE_URL, gameOrigin),
      ...(webWorkerProxyTarget ? [workerDevProxyPlugin(webWorkerProxyTarget)] : []),
      // The Firebase packages ship no license text. The one of TypeScript is the Apache License that they are under.
      noticesPlugin(["THIRD_PARTY_NOTICES.md", "src/components/ui/THIRD_PARTY_LICENSES.md", "node_modules/tailwindcss/LICENSE", "node_modules/typescript/LICENSE.txt"]),
      tanstackRouter({ autoCodeSplitting: true }),
      react(),
      VitePWA({
        injectRegister: false,
        includeAssets: ["icons/favicon-16x16.png", "icons/favicon-32x32.png"],
        // The system loads the large icons itself when somebody installs the app.
        includeManifestIcons: false,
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
              src: "/icons/icon-512x512.webp",
              sizes: "512x512",
              type: "image/webp",
              purpose: "any",
            },
            {
              src: "/icons/icon-512x512.webp",
              sizes: "512x512",
              type: "image/webp",
              purpose: "maskable",
            },
          ],
        },
        registerType: "autoUpdate",
        workbox: {
          // Registration is app-owned, so the plugin does not apply its
          // autoUpdate defaults. Activate and claim clients explicitly.
          // Its map would name folders of the machine that builds.
          sourcemap: false,
          skipWaiting: true,
          clientsClaim: true,
          // The cached page carries the isolation headers, and sign-in needs the login page without them.
          // A picture or video opened in its own tab comes from Engine.
          navigateFallbackDenylist: [/^\/(login|register)([/?]|$)/, /^\/licenses\.txt$/, /^\/(api|r2)\//],
          // Only the app shell. Pictures load when a page shows them, and the small icons come from the list above.
          globPatterns: ["**/*.{js,css,html,svg,woff2}"],
          // Large, and only for players who create, which needs the network anyway.
          globIgnores: ["assets/ai-sdk-*"],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        },
      }),
    ],
    build: {
      // The code is public, and a report of an error names a line of it. Browsers load these files only for their developer tools.
      sourcemap: true,
      // Vite 8 starts at Safari 16.4 and writes media queries that an iPhone on iOS 16.0 to 16.3 ignores.
      target: ["chrome107", "edge107", "firefox104", "safari16"],
      // An inlined font travels with the stylesheet, which delays the first page, even when no text needs it.
      assetsInlineLimit: (file) => (/\.woff2?$/u.test(file) ? false : undefined),
      // Keeps the @license comments, which GSAP forbids to remove.
      rolldownOptions: { output: {
        comments: { legal: true },
        chunkFileNames: ({ moduleIds }) => `assets/${moduleIds.some((id) => id.includes("/@ai-sdk/")) ? "ai-sdk-" : ""}[name]-[hash].js`,
      } },
    },
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    server: {
      allowedHosts: true as const,
      proxy: {
        // Comes before "/api", as the first match wins.
        "/api/codex": {
          target: codexShellProxyTarget,
          changeOrigin: true,
          rewrite: (url) => url.replace(/^\/api\/codex/u, "") || "/",
        },
        "/api/studio/drafts": {
          target: env.VITE_STUDIO_ORIGIN,
          changeOrigin: true,
          rewrite: (url) => url.replace("/api/studio/", "/api/"),
        },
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
        // Keeps the Host of the browser, by which the gateway knows a page of another name that leads here.
        ...(localGateway && { "/__local": { target: localGateway } }),
        "/health": {
          target: engineProxyTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
