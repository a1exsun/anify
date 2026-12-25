import { createHash, randomUUID } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  promises as fs,
  type Stats,
} from "node:fs";
import { createGunzip, createGzip } from "node:zlib";
import { dirname, join, relative, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { OIY_PROVIDER } from "../shared/oiyGateway.js";
import type { SessionExportDescriptor, SessionSnapshotPointer } from "../shared/types.js";

const FIRST_LINE_MAX_BYTES = 64 * 1024;
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const THREAD_ID_RE = new RegExp(`^${UUID_PATTERN}$`, "iu");
const ROLLOUT_PATH_RE = new RegExp(
  `^sessions/(\\d{4})/(\\d{2})/(\\d{2})/rollout-(\\d{4})-(\\d{2})-(\\d{2})T\\d{2}-\\d{2}-\\d{2}-(${UUID_PATTERN})\\.jsonl$`,
  "iu",
);

export type SnapshotRestoreDescriptor = SessionExportDescriptor;

export type ExportedSnapshot = {
  descriptor: SessionExportDescriptor;
  stream: Readable;
  cleanup(): Promise<void>;
};

export class SessionSnapshotService {
  constructor(
    private readonly codexHome: string,
    private readonly maxBytes: number,
  ) {}

  async exportSession(codexThreadId: string): Promise<ExportedSnapshot> {
    validateThreadId(codexThreadId);
    const located = await this.locateRollout(codexThreadId);
    const before = await checkedFileStat(located.absolutePath, this.maxBytes);
    const inspected = await inspectRollout(located.absolutePath, codexThreadId, this.maxBytes);
    if (inspected.byteLength !== before.size) {
      throw new SnapshotError("SNAPSHOT_SOURCE_CHANGED");
    }

    const gzipPath = join(dirname(located.absolutePath), `.snapshot-export-${randomUUID()}.jsonl.gz`);
    const rawDigest = createHash("sha256");
    const gzipDigest = createHash("sha256");
    let rawByteLength = 0;
    let gzipByteLength = 0;
    const rawMeter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        rawByteLength += chunk.byteLength;
        if (rawByteLength > inspected.byteLength || rawByteLength > before.size) {
          callback(new SnapshotError("SNAPSHOT_SOURCE_CHANGED"));
          return;
        }
        rawDigest.update(chunk);
        callback(null, chunk);
      },
    });
    const gzipMeter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        gzipByteLength += chunk.byteLength;
        gzipDigest.update(chunk);
        callback(null, chunk);
      },
    });
    try {
      await pipeline(
        createReadStream(located.absolutePath),
        rawMeter,
        createGzip({ level: 9 }),
        gzipMeter,
        createWriteStream(gzipPath, { flags: "wx", mode: 0o600 }),
      );
      const after = await checkedFileStat(located.absolutePath, this.maxBytes);
      if (!sameFileVersion(before, after)) {
        throw new SnapshotError("SNAPSHOT_SOURCE_CHANGED");
      }
      if (
        rawByteLength !== inspected.byteLength ||
        rawDigest.digest("hex") !== inspected.sha256
      ) {
        throw new SnapshotError("SNAPSHOT_SOURCE_CHANGED");
      }
      const gzipStat = await fs.stat(gzipPath);
      if (!gzipStat.isFile() || gzipStat.size !== gzipByteLength || gzipByteLength <= 0) {
        throw new SnapshotError("SNAPSHOT_EXPORT_FAILED");
      }
      const descriptor: SessionExportDescriptor = {
        relativeRolloutPath: located.relativePath,
        codexThreadId,
        sha256: inspected.sha256,
        byteLength: inspected.byteLength,
        gzipSha256: gzipDigest.digest("hex"),
        gzipByteLength,
        formatVersion: 1,
      };
      const stream = createReadStream(gzipPath);
      let cleaned = false;
      const cleanup = async () => {
        if (cleaned) {
          return;
        }
        cleaned = true;
        await fs.rm(gzipPath, { force: true });
      };
      stream.once("close", () => void cleanup());
      stream.once("error", () => void cleanup());
      return { descriptor, stream, cleanup };
    } catch (error) {
      await fs.rm(gzipPath, { force: true });
      throw snapshotError(error, "SNAPSHOT_EXPORT_FAILED");
    }
  }

  async restoreSession(input: Readable, descriptor: SnapshotRestoreDescriptor): Promise<void> {
    validateDescriptor(descriptor, this.maxBytes);
    validateCanonicalRolloutPath(descriptor.relativeRolloutPath, descriptor.codexThreadId);
    const codexHomeReal = await fs.realpath(this.codexHome);
    const target = resolve(codexHomeReal, descriptor.relativeRolloutPath);
    assertConfined(codexHomeReal, target);
    const parent = dirname(target);
    await fs.mkdir(parent, { recursive: true, mode: 0o700 });
    const parentReal = await fs.realpath(parent);
    assertConfined(codexHomeReal, parentReal);
    const tempPath = join(parentReal, `.snapshot-restore-${randomUUID()}.tmp`);

    const gzipDigest = createHash("sha256");
    const rawDigest = createHash("sha256");
    let gzipBytes = 0;
    let rawBytes = 0;
    let firstLine = Buffer.alloc(0);
    let firstLineComplete = false;
    const compressedMeter = new Transform({
      transform: (chunk: Buffer, _encoding, callback) => {
        gzipBytes += chunk.byteLength;
        if (gzipBytes > descriptor.gzipByteLength) {
          callback(new SnapshotError("SNAPSHOT_COMPRESSED_SIZE_MISMATCH"));
          return;
        }
        gzipDigest.update(chunk);
        callback(null, chunk);
      },
    });
    const rawMeter = new Transform({
      transform: (chunk: Buffer, _encoding, callback) => {
        rawBytes += chunk.byteLength;
        if (rawBytes > this.maxBytes || rawBytes > descriptor.byteLength) {
          callback(new SnapshotError("SNAPSHOT_TOO_LARGE"));
          return;
        }
        rawDigest.update(chunk);
        if (!firstLineComplete) {
          const newline = chunk.indexOf(0x0a);
          const prefix = newline >= 0 ? chunk.subarray(0, newline) : chunk;
          if (firstLine.byteLength + prefix.byteLength > FIRST_LINE_MAX_BYTES) {
            callback(new SnapshotError("SNAPSHOT_SESSION_META_INVALID"));
            return;
          }
          firstLine = Buffer.concat([firstLine, prefix]);
          firstLineComplete = newline >= 0;
        }
        callback(null, chunk);
      },
    });

    try {
      await pipeline(
        input,
        compressedMeter,
        createGunzip(),
        rawMeter,
        createWriteStream(tempPath, { flags: "wx", mode: 0o600 }),
      );
      if (
        gzipBytes !== descriptor.gzipByteLength ||
        gzipDigest.digest("hex") !== descriptor.gzipSha256
      ) {
        throw new SnapshotError("SNAPSHOT_COMPRESSED_HASH_MISMATCH");
      }
      if (rawBytes !== descriptor.byteLength || rawDigest.digest("hex") !== descriptor.sha256) {
        throw new SnapshotError("SNAPSHOT_HASH_MISMATCH");
      }
      if (!firstLineComplete) {
        throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
      }
      validateSessionMeta(firstLine.toString("utf8"), descriptor.codexThreadId);
      const handle = await fs.open(tempPath, "r");
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(tempPath, target);
    } catch (error) {
      await fs.rm(tempPath, { force: true });
      throw snapshotError(error, "SNAPSHOT_RESTORE_FAILED");
    }
  }

  async verifyOiySnapshot(pointer: SessionSnapshotPointer, model: string): Promise<void> {
    const { codexThreadId } = pointer;
    validateThreadId(codexThreadId);
    const { absolutePath, relativePath } = await this.locateRollout(codexThreadId);
    const stat = await checkedFileStat(absolutePath, this.maxBytes);
    if (pointer.formatVersion !== 1 || relativePath !== pointer.relativeRolloutPath || stat.size !== pointer.byteLength) {
      throw new SnapshotError("SNAPSHOT_SOURCE_CHANGED");
    }
    const bytes = await fs.readFile(absolutePath);
    if (createHash("sha256").update(bytes).digest("hex") !== pointer.sha256) {
      throw new SnapshotError("SNAPSHOT_SOURCE_CHANGED");
    }
    const [first, ...lines] = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trimEnd().split("\n");
    validateSessionMeta(first!, codexThreadId);
    const meta = JSON.parse(first!).payload as { model_provider?: unknown; model?: unknown };
    if (meta.model_provider !== OIY_PROVIDER || (meta.model !== undefined && meta.model !== model)) {
      throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
    }
    let hasTurn = false;
    for (const line of lines) {
      const record = JSON.parse(line) as { type: string; payload: { model?: string } };
      if (!record.payload || typeof record.payload !== "object" || typeof record.type !== "string" || record.type === "session_meta") {
        throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
      }
      if (record.type === "turn_context") {
        if (record.payload.model !== model) throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
        hasTurn = true;
      }
    }
    if (!hasTurn) throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
  }

  private async locateRollout(codexThreadId: string): Promise<{ absolutePath: string; relativePath: string }> {
    const codexHomeReal = await fs.realpath(this.codexHome);
    const sessionsRoot = resolve(codexHomeReal, "sessions");
    const sessionsReal = await fs.realpath(sessionsRoot).catch(() => {
      throw new SnapshotError("SNAPSHOT_ROLLOUT_NOT_FOUND");
    });
    assertConfined(codexHomeReal, sessionsReal);
    const matches: Array<{ absolutePath: string; relativePath: string }> = [];
    let visited = 0;
    for await (const file of walkFiles(sessionsReal, 3)) {
      visited += 1;
      if (visited > 50_000) {
        throw new SnapshotError("SNAPSHOT_ROLLOUT_SCAN_LIMIT");
      }
      if (!file.endsWith(`-${codexThreadId}.jsonl`)) {
        continue;
      }
      const real = await fs.realpath(file);
      assertConfined(sessionsReal, real);
      const relativePath = normalizeRelative(relative(codexHomeReal, real));
      validateCanonicalRolloutPath(relativePath, codexThreadId);
      matches.push({ absolutePath: real, relativePath });
    }
    if (matches.length !== 1) {
      throw new SnapshotError(matches.length === 0 ? "SNAPSHOT_ROLLOUT_NOT_FOUND" : "SNAPSHOT_ROLLOUT_AMBIGUOUS");
    }
    return matches[0] as { absolutePath: string; relativePath: string };
  }
}

export function restoreDescriptorFromHeaders(headers: Record<string, string | string[] | undefined>): SnapshotRestoreDescriptor {
  return {
    relativeRolloutPath: singleHeader(headers["x-anify-rollout-path"]),
    codexThreadId: singleHeader(headers["x-anify-codex-thread-id"]),
    sha256: singleHeader(headers["x-anify-sha256"]).toLowerCase(),
    byteLength: numberHeader(headers["x-anify-byte-length"]),
    gzipSha256: singleHeader(headers["x-anify-gzip-sha256"]).toLowerCase(),
    gzipByteLength: numberHeader(headers["content-length"]),
    formatVersion: numberHeader(headers["x-anify-snapshot-format"]) as 1,
  };
}

export function exportHeaders(descriptor: SessionExportDescriptor): Record<string, string> {
  return {
    "content-type": "application/gzip",
    "content-length": String(descriptor.gzipByteLength),
    "cache-control": "no-store",
    "x-anify-rollout-path": descriptor.relativeRolloutPath,
    "x-anify-codex-thread-id": descriptor.codexThreadId,
    "x-anify-sha256": descriptor.sha256,
    "x-anify-byte-length": String(descriptor.byteLength),
    "x-anify-gzip-sha256": descriptor.gzipSha256,
    "x-anify-snapshot-format": String(descriptor.formatVersion),
  };
}

export class SnapshotError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SnapshotError";
  }
}

async function inspectRollout(
  path: string,
  codexThreadId: string,
  maxBytes: number,
): Promise<{ sha256: string; byteLength: number }> {
  const digest = createHash("sha256");
  let byteLength = 0;
  let firstLine = Buffer.alloc(0);
  let firstLineComplete = false;
  for await (const chunk of createReadStream(path)) {
    byteLength += chunk.byteLength;
    if (byteLength > maxBytes) {
      throw new SnapshotError("SNAPSHOT_TOO_LARGE");
    }
    digest.update(chunk);
    if (!firstLineComplete) {
      const newline = chunk.indexOf(0x0a);
      const prefix = newline >= 0 ? chunk.subarray(0, newline) : chunk;
      if (firstLine.byteLength + prefix.byteLength > FIRST_LINE_MAX_BYTES) {
        throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
      }
      firstLine = Buffer.concat([firstLine, prefix]);
      firstLineComplete = newline >= 0;
    }
  }
  if (!firstLineComplete || byteLength <= 0) {
    throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
  }
  validateSessionMeta(firstLine.toString("utf8"), codexThreadId);
  return { sha256: digest.digest("hex"), byteLength };
}

async function checkedFileStat(path: string, maxBytes: number): Promise<Stats> {
  const stat = await fs.stat(path);
  if (!stat.isFile() || stat.size <= 0 || stat.size > maxBytes) {
    throw new SnapshotError(stat.size > maxBytes ? "SNAPSHOT_TOO_LARGE" : "SNAPSHOT_ROLLOUT_INVALID");
  }
  return stat;
}

function sameFileVersion(before: Stats, after: Stats): boolean {
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size && before.mtimeMs === after.mtimeMs;
}

async function* walkFiles(root: string, depth: number): AsyncGenerator<string> {
  if (depth < 0) {
    return;
  }
  const directory = await fs.opendir(root);
  for await (const entry of directory) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const path = join(root, entry.name);
    if (entry.isFile()) {
      yield path;
    } else if (entry.isDirectory() && depth > 0) {
      yield* walkFiles(path, depth - 1);
    }
  }
}

function validateCanonicalRolloutPath(relativePath: string, codexThreadId: string): void {
  const match = ROLLOUT_PATH_RE.exec(relativePath);
  if (!match || match[7]?.toLowerCase() !== codexThreadId.toLowerCase()) {
    throw new SnapshotError("SNAPSHOT_PATH_INVALID");
  }
  if (match[1] !== match[4] || match[2] !== match[5] || match[3] !== match[6]) {
    throw new SnapshotError("SNAPSHOT_PATH_INVALID");
  }
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new SnapshotError("SNAPSHOT_PATH_INVALID");
  }
}

function validateSessionMeta(line: string, codexThreadId: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
  }
  if (
    !parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
    (parsed as { type?: unknown }).type !== "session_meta" ||
    !(parsed as { payload?: unknown }).payload ||
    typeof (parsed as { payload: { id?: unknown } }).payload.id !== "string" ||
    (parsed as { payload: { id: string } }).payload.id.toLowerCase() !== codexThreadId.toLowerCase()
  ) {
    throw new SnapshotError("SNAPSHOT_SESSION_META_INVALID");
  }
}

function validateDescriptor(descriptor: SnapshotRestoreDescriptor, maxBytes: number): void {
  validateThreadId(descriptor.codexThreadId);
  if (
    descriptor.formatVersion !== 1 ||
    !/^[a-f0-9]{64}$/u.test(descriptor.sha256) ||
    !/^[a-f0-9]{64}$/u.test(descriptor.gzipSha256) ||
    !Number.isSafeInteger(descriptor.byteLength) || descriptor.byteLength <= 0 || descriptor.byteLength > maxBytes ||
    !Number.isSafeInteger(descriptor.gzipByteLength) || descriptor.gzipByteLength <= 0 || descriptor.gzipByteLength > maxBytes + 1024 * 1024
  ) {
    throw new SnapshotError("SNAPSHOT_DESCRIPTOR_INVALID");
  }
}

function validateThreadId(value: string): void {
  if (!THREAD_ID_RE.test(value)) {
    throw new SnapshotError("SNAPSHOT_THREAD_ID_INVALID");
  }
}

function assertConfined(root: string, candidate: string): void {
  const normalizedRoot = root.endsWith(sep) ? root : `${root}${sep}`;
  if (candidate !== root && !candidate.startsWith(normalizedRoot)) {
    throw new SnapshotError("SNAPSHOT_PATH_INVALID");
  }
}

function normalizeRelative(value: string): string {
  return value.split(sep).join("/");
}

function singleHeader(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new SnapshotError("SNAPSHOT_DESCRIPTOR_INVALID");
  }
  return value.trim();
}

function numberHeader(value: string | string[] | undefined): number {
  const parsed = Number(singleHeader(value));
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new SnapshotError("SNAPSHOT_DESCRIPTOR_INVALID");
  }
  return parsed;
}

function snapshotError(error: unknown, fallback: string): SnapshotError {
  return error instanceof SnapshotError ? error : new SnapshotError(fallback);
}

export function nodeReadable(value: unknown): Readable {
  if (value instanceof Readable) {
    return value;
  }
  throw new SnapshotError("SNAPSHOT_BODY_INVALID");
}
