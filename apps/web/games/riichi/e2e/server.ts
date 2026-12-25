// Test-only: serves the files of the built ZIP from one origin and a simulated host page from another.
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json" };

function unzipStored(file: string) {
  const data = fs.readFileSync(file);
  const files = new Map<string, Buffer>();
  for (let at = 0; data.readUInt32LE(at) === 0x04034b50;) {
    const size = data.readUInt32LE(at + 18), name = data.readUInt16LE(at + 26), extra = data.readUInt16LE(at + 28);
    const body = at + 30 + name + extra;
    files.set(data.toString("utf8", at + 30, at + 30 + name), data.subarray(body, body + size));
    at = body + size;
  }
  return files;
}

const listen = (handler: http.RequestListener) => new Promise<http.Server>((resolve) => {
  const server = http.createServer(handler).listen(0, "127.0.0.1", () => resolve(server));
});

const port = (server: http.Server) => (server.address() as AddressInfo).port;

export async function serve() {
  const files = unzipStored(path.join(import.meta.dirname, "../dist/riichi-1.0.0.zip"));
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
