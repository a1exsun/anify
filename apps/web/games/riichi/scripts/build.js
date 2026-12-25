"use strict";
// Builds dist/package (the standalone site) and a byte-for-byte reproducible dist/riichi-<version>.zip.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { createHash } = require("node:crypto");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const out = path.join(root, "dist", "package");
const license = fs.readFileSync(path.join(root, "node_modules/@kobalab/majiang-core/LICENSE"), "utf8");

/** Stored entries with fixed timestamps, so the bytes never depend on the clock or the zlib build. */
function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, data] of files) {
    const meta = Buffer.alloc(26);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt16LE(0x21, 8); // 1980-01-01
    meta.writeUInt32LE(zlib.crc32(data), 10);
    meta.writeUInt32LE(data.length, 14);
    meta.writeUInt32LE(data.length, 18);
    meta.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), meta, Buffer.from(name), data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    centrals.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), meta, tail, Buffer.from(name)]));
    locals.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const name of ["index.html", "manifest.json"]) fs.copyFileSync(path.join(root, "static", name), path.join(out, name));
esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: { game: "src/main.js" },
  outdir: out,
  bundle: true,
  minify: true,
  format: "iife",
  charset: "utf8",
  target: "es2019",
  legalComments: "inline",
  banner: { js: `/*! @kobalab/majiang-core 1.4.1\n${license}*/` },
});
esbuild.buildSync({
  absWorkingDir: root, entryPoints: ["static/game.css"], outdir: out, minify: true, target: ["chrome80", "safari14", "firefox78"],
});

const { id, version } = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
const files = fs.readdirSync(out).sort().map((name) => [name, fs.readFileSync(path.join(out, name))]);
const archive = zip(files);
const target = path.join(root, "dist", `${id}-${version}.zip`);
fs.writeFileSync(target, archive);
for (const [name, data] of files) console.log(`${String(data.length).padStart(8)}  ${name}`);
console.log(`${target}\n${archive.length} bytes, sha256 ${createHash("sha256").update(archive).digest("hex")}`);
