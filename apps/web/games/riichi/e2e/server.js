"use strict";
// Test-only: serves the files of the built ZIP from one origin and a simulated host page from another.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json" };

function unzipStored(file) {
  const data = fs.readFileSync(file);
  const files = new Map();
  for (let at = 0; data.readUInt32LE(at) === 0x04034b50;) {
    const size = data.readUInt32LE(at + 18), name = data.readUInt16LE(at + 26), extra = data.readUInt16LE(at + 28);
    const body = at + 30 + name + extra;
    files.set(data.toString("utf8", at + 30, at + 30 + name), data.subarray(body, body + size));
    at = body + size;
  }
  return files;
}

const listen = (handler) => new Promise((resolve) => {
  const server = http.createServer(handler).listen(0, "127.0.0.1", () => resolve(server));
});

async function serve() {
  const files = unzipStored(path.join(__dirname, "../dist/riichi-1.0.0.zip"));
  const game = await listen((req, res) => {
    const name = new URL(req.url, "http://x").pathname.slice(1) || "index.html";
    const origin = `http://${req.headers.host}`;
    if (!files.has(name)) return res.writeHead(404).end();
    res.writeHead(200, {
      "content-type": TYPES[path.extname(name)],
      "content-security-policy": `default-src 'none'; script-src ${origin}; style-src ${origin}; img-src ${origin}; connect-src 'none'`,
    }).end(files.get(name));
  });
  const gameUrl = `http://127.0.0.1:${game.address().port}/index.html`;
  const page = fs.readFileSync(path.join(__dirname, "host.html"), "utf8");
  const host = await listen((req, res) => res.writeHead(200, { "content-type": TYPES[".html"] }).end(page));
  return {
    gameUrl,
    hostUrl: `http://localhost:${host.address().port}/?game=${encodeURIComponent(gameUrl)}`,
    close: () => Promise.all([game, host].map((s) => new Promise((r) => { s.closeAllConnections(); s.close(r); }))),
  };
}

module.exports = { serve, unzipStored };
