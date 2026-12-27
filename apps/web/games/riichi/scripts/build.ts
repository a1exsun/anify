// Builds the game in the current folder: dist/package (the standalone site) and a byte-for-byte reproducible dist/<id>-<version>.zip.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import esbuild from "esbuild";

const root = process.cwd();
const out = path.join(root, "dist", "package");
const license = fs.readFileSync(path.join(import.meta.dirname, "../node_modules/@kobalab/majiang-core/LICENSE"), "utf8");

/** Stored entries with fixed timestamps, so the bytes never depend on the clock or the zlib build. */
function zip(files: [name: string, data: Buffer][]) {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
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
const { metafile } = esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: { game: "src/main.ts" },
  outdir: out,
  bundle: true,
  minify: true,
  format: "iife",
  charset: "utf8",
  loader: { ".glb": "binary" },
  target: "es2019",
  tsconfigRaw: { compilerOptions: { strict: true } }, // keeps the bundle in strict mode
  legalComments: "inline",
  metafile: true,
});
if (Object.keys(metafile.inputs).some((file) => file.includes("majiang-core"))) {
  const script = path.join(out, "game.js");
  fs.writeFileSync(script, `/*! @kobalab/majiang-core 1.4.1\n${license}*/\n${fs.readFileSync(script, "utf8")}`);
}
if (fs.existsSync(path.join(root, "static/game.css"))) esbuild.buildSync({
  absWorkingDir: root, entryPoints: ["static/game.css"], outdir: out, minify: true, target: ["chrome80", "safari14", "firefox78"],
});

const { id, version } = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")) as { id: string; version: string };
const files = fs.readdirSync(out).sort().map((name): [string, Buffer] => [name, fs.readFileSync(path.join(out, name))]);
const archive = zip(files);
const target = path.join(root, "dist", `${id}-${version}.zip`);
fs.writeFileSync(target, archive);
for (const [name, data] of files) console.log(`${String(data.length).padStart(8)}  ${name}`);
console.log(`${target}\n${archive.length} bytes, sha256 ${createHash("sha256").update(archive).digest("hex")}`);
