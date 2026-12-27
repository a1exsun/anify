// Test-only: serves the built files from one origin and a simulated host page from another.
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { buildGame } from "../../build.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };

const listen = (handler: http.RequestListener) => new Promise<http.Server>((resolve) => {
  const server = http.createServer(handler).listen(0, "127.0.0.1", () => resolve(server));
});

const port = (server: http.Server) => (server.address() as AddressInfo).port;

export async function serve() {
  const files = await buildGame("riichi");
  const game = await listen((req, res) => {
    const name = new URL(req.url!, "http://x").pathname.slice(1) || "index.html";
    const origin = `http://${req.headers.host}`, body = files.get(name);
    if (!body) return res.writeHead(404).end();
    res.writeHead(200, {
      "content-type": TYPES[path.extname(name)],
      "content-security-policy": `default-src 'none'; script-src ${origin}; style-src ${origin}; img-src ${origin}; connect-src 'none'`,
    }).end(body);
  });
  const gameUrl = `http://127.0.0.1:${port(game)}/index.html`;
  const page = fs.readFileSync(path.join(import.meta.dirname, "host.html"), "utf8");
  const host = await listen((_, res) => res.writeHead(200, { "content-type": TYPES[".html"] }).end(page));
  return {
    gameUrl,
    hostUrl: `http://localhost:${port(host)}/?game=${encodeURIComponent(gameUrl)}`,
    close: () => Promise.all([game, host].map((s) => new Promise<void>((r) => { s.closeAllConnections(); s.close(() => r()); }))),
  };
}
