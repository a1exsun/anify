import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import {
  SessionSnapshotService,
  SnapshotError,
  type SnapshotRestoreDescriptor,
} from "../../src/server/sessionSnapshots.js";

const THREAD_ID = "019d0000-0000-7000-8000-000000000001";
const RELATIVE = `sessions/2026/07/10/rollout-2026-07-10T00-00-00-${THREAD_ID}.jsonl`;
const homes: string[] = [];

afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => fs.rm(home, { recursive: true, force: true })));
});

describe("SessionSnapshotService", () => {
  it("streams, validates, compresses, and restores the canonical rollout after container sleep", async () => {
    const home = await testHome();
    const original = rolloutBytes(THREAD_ID);
    await writeRollout(home, original);
    const service = new SessionSnapshotService(home, 1024 * 1024);

    const exported = await service.exportSession(THREAD_ID);
    const compressed = await collect(exported.stream);
    expect(exported.descriptor).toMatchObject({
      relativeRolloutPath: RELATIVE,
      codexThreadId: THREAD_ID,
      sha256: createHash("sha256").update(original).digest("hex"),
      byteLength: original.byteLength,
      gzipByteLength: compressed.byteLength,
      formatVersion: 1,
    });

    await fs.writeFile(join(home, RELATIVE), "partial stale rollout");
    await service.restoreSession(Readable.from(compressed), exported.descriptor);
    await expect(fs.readFile(join(home, RELATIVE))).resolves.toEqual(original);
  });

  it("fails closed for missing, tampered, oversized, and mismatched rollout state", async () => {
    const home = await testHome();
    const service = new SessionSnapshotService(home, 256);
    await expect(service.exportSession(THREAD_ID)).rejects.toMatchObject({ code: "SNAPSHOT_ROLLOUT_NOT_FOUND" });

    await writeRollout(home, rolloutBytes("019d0000-0000-7000-8000-000000000002"));
    await expect(service.exportSession(THREAD_ID)).rejects.toBeInstanceOf(SnapshotError);

    await fs.rm(home, { recursive: true, force: true });
    await fs.mkdir(home, { recursive: true });
    await writeRollout(home, Buffer.concat([rolloutBytes(THREAD_ID), Buffer.alloc(512, 0x61), Buffer.from("\n")]));
    await expect(service.exportSession(THREAD_ID)).rejects.toMatchObject({ code: "SNAPSHOT_TOO_LARGE" });
  });

  it("stores a session above the limit once the unused records are left out, so an outgrown session recovers", async () => {
    const home = await testHome();
    const limit = 16 * 1024 * 1024;
    const record = (type: string, payload: object) => `${JSON.stringify({ timestamp: "2026-07-10T00:00:01.000Z", type, payload })}\n`;
    const reply = record("response_item", { type: "message", role: "assistant", text: "the reply" });
    await writeRollout(home, Buffer.concat([
      rolloutBytes(THREAD_ID),
      ...Array.from({ length: 17 }, () => Buffer.from(record("event_msg", { type: "mcp_tool_call_end", result: "x".repeat(1024 * 1024) }))),
      Buffer.from(reply),
    ]));
    expect((await fs.stat(join(home, RELATIVE))).size).toBeGreaterThan(limit);
    const service = new SessionSnapshotService(home, limit);

    const exported = await service.exportSession(THREAD_ID);
    await service.restoreSession(Readable.from(await collect(exported.stream)), exported.descriptor);
    await expect(fs.readFile(join(home, RELATIVE), "utf8")).resolves.toBe(rolloutBytes(THREAD_ID).toString() + reply);
  });

  it("rejects path injection before writing and rejects a tampered gzip stream", async () => {
    const home = await testHome();
    const original = rolloutBytes(THREAD_ID);
    await writeRollout(home, original);
    const service = new SessionSnapshotService(home, 1024 * 1024);
    const exported = await service.exportSession(THREAD_ID);
    const compressed = await collect(exported.stream);

    const injected: SnapshotRestoreDescriptor = {
      ...exported.descriptor,
      relativeRolloutPath: `../../escape-${THREAD_ID}.jsonl`,
    };
    await expect(service.restoreSession(Readable.from(compressed), injected)).rejects.toMatchObject({
      code: "SNAPSHOT_PATH_INVALID",
    });
    await expect(fs.stat(join(home, "..", `escape-${THREAD_ID}.jsonl`))).rejects.toThrow();

    const tampered = Buffer.from(compressed);
    tampered[Math.floor(tampered.byteLength / 2)] ^= 0xff;
    await expect(service.restoreSession(Readable.from(tampered), exported.descriptor)).rejects.toBeInstanceOf(SnapshotError);
  });

  it("rejects malformed thread ids and ambiguous rollout ownership", async () => {
    const home = await testHome();
    const service = new SessionSnapshotService(home, 1024 * 1024);
    await expect(service.exportSession("../../another-user")).rejects.toMatchObject({
      code: "SNAPSHOT_THREAD_ID_INVALID",
    });

    const bytes = rolloutBytes(THREAD_ID);
    await writeRollout(home, bytes);
    await writeRolloutAt(
      home,
      `sessions/2026/07/11/rollout-2026-07-11T00-00-00-${THREAD_ID}.jsonl`,
      bytes,
    );
    await expect(service.exportSession(THREAD_ID)).rejects.toMatchObject({
      code: "SNAPSHOT_ROLLOUT_AMBIGUOUS",
    });
  });

  it("rejects malformed or oversized session metadata before compression", async () => {
    const home = await testHome();
    const service = new SessionSnapshotService(home, 128 * 1024);
    await writeRollout(home, Buffer.from("not-json\n"));
    await expect(service.exportSession(THREAD_ID)).rejects.toMatchObject({
      code: "SNAPSHOT_SESSION_META_INVALID",
    });

    await writeRollout(home, Buffer.concat([
      Buffer.alloc(64 * 1024 + 1, 0x61),
      Buffer.from("\n"),
    ]));
    await expect(service.exportSession(THREAD_ID)).rejects.toMatchObject({
      code: "SNAPSHOT_SESSION_META_INVALID",
    });
  });

  it("rejects descriptor, compressed digest, and raw digest tampering", async () => {
    const home = await testHome();
    const original = rolloutBytes(THREAD_ID);
    await writeRollout(home, original);
    const service = new SessionSnapshotService(home, 1024 * 1024);
    const exported = await service.exportSession(THREAD_ID);
    const compressed = await collect(exported.stream);

    await expect(service.restoreSession(Readable.from(compressed), {
      ...exported.descriptor,
      formatVersion: 2 as 1,
    })).rejects.toMatchObject({ code: "SNAPSHOT_DESCRIPTOR_INVALID" });
    await expect(service.restoreSession(Readable.from(compressed), {
      ...exported.descriptor,
      gzipSha256: "0".repeat(64),
    })).rejects.toMatchObject({ code: "SNAPSHOT_COMPRESSED_HASH_MISMATCH" });
    await expect(service.restoreSession(Readable.from(compressed), {
      ...exported.descriptor,
      sha256: "0".repeat(64),
    })).rejects.toMatchObject({ code: "SNAPSHOT_HASH_MISMATCH" });

    await expect(exported.cleanup()).resolves.toBeUndefined();
    await expect(exported.cleanup()).resolves.toBeUndefined();
  });
});

async function testHome(): Promise<string> {
  const home = await fs.mkdtemp(join(tmpdir(), "anify-snapshot-test-"));
  homes.push(home);
  return home;
}

async function writeRollout(home: string, bytes: Buffer): Promise<void> {
  await writeRolloutAt(home, RELATIVE, bytes);
}

async function writeRolloutAt(home: string, relativePath: string, bytes: Buffer): Promise<void> {
  const path = join(home, relativePath);
  await fs.mkdir(join(path, ".."), { recursive: true });
  await fs.writeFile(path, bytes);
}

function rolloutBytes(threadId: string): Buffer {
  return Buffer.from([
    JSON.stringify({
      timestamp: "2026-07-10T00:00:00.000Z",
      type: "session_meta",
      payload: { id: threadId },
    }),
    JSON.stringify({ timestamp: "2026-07-10T00:00:01.000Z", type: "event_msg", payload: {} }),
    "",
  ].join("\n"));
}

async function collect(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
