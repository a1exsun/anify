import { beforeEach, describe, expect, it, vi } from "vitest";
import worker, { CodexShell, verifiedUserShard } from "../../src/index.js";

const verifyAuthorization = vi.hoisted(() => vi.fn());

vi.mock("../../src/worker/firebaseJwt.js", () => ({
  verifyFirebaseAuthorizationHeader: verifyAuthorization,
}));

describe("Worker runtime adapter", () => {
  beforeEach(() => {
    verifyAuthorization.mockReset();
  });

  it("logs why the container stopped and awaits interruption of its active runs", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    let release!: () => void;
    const interruptActiveRuns = vi.fn(() => new Promise<void>(resolve => { release = resolve; }));
    let settled = false;
    const stopping = CodexShell.prototype.onStop.call({ core: { interruptActiveRuns } } as never, { exitCode: 137, reason: "runtime_signal" });
    expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ code: "CODEX_SHELL_CONTAINER_STOPPED", exitCode: 137, reason: "runtime_signal" }));
    log.mockRestore();
    void stopping.then(() => { settled = true; });
    expect(interruptActiveRuns).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(settled).toBe(false);
    release();
    await stopping;
    expect(settled).toBe(true);
  });

  it("[WORKER-ROUTE-001] serves health without starting a user container", async () => {
    const calls: string[] = [];
    const env = {
      ANIFY_CODEX_RUN_DLQ_NAME: "runs-dlq",
      CODEX_SHELL: {
        getByName(name: string) {
          calls.push(name);
          throw new Error("must not route");
        },
      },
    };

    const response = await worker.fetch(new Request("http://shell.test/health"), env as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect((await worker.fetch(new Request("http://shell.test/"), env as never)).status).toBe(200);
    expect(calls).toEqual([]);
  });

  it("selects the shard from the verified uid, never an unsigned JWT payload", async () => {
    const forgedVictimToken = "Bearer header.eyJzdWIiOiJ2aWN0aW0ifQ.signature";
    const forgedOtherToken = "Bearer header.eyJzdWIiOiJvdGhlciJ9.signature";
    const verifier = async () => ({
      uid: "verified-user",
      firebaseIdToken: "verified-token",
      firebaseIdTokenExpiresAt: 4_102_444_800,
    });

    const first = await verifiedUserShard(forgedVictimToken, "demo-project", verifier);
    const second = await verifiedUserShard(forgedOtherToken, "demo-project", verifier);
    const anotherUser = await verifiedUserShard(forgedVictimToken, "demo-project", async () => ({
      uid: "another-verified-user",
      firebaseIdToken: "another-token",
      firebaseIdTokenExpiresAt: 4_102_444_800,
    }));

    expect(first).toBe(second);
    expect(first).toMatch(/^user-[a-f0-9]{64}$/u);
    expect(anotherUser).not.toBe(first);
  });

  it("rejects unauthenticated public requests before resolving a user container", async () => {
    verifyAuthorization.mockRejectedValue(new Error("invalid Firebase token"));
    const idFromName = vi.fn();

    const response = await worker.fetch(new Request("http://shell.test/ready"), {
      FIREBASE_PROJECT_ID: "demo-project",
      CODEX_SHELL: { idFromName },
    } as never);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: "ANIFY_LOGIN_REQUIRED" });
    expect(idFromName).not.toHaveBeenCalled();
  });

  it("fails closed on missing model credentials before resolving a user container", async () => {
    verifyAuthorization.mockResolvedValue(firebaseUser("verified-user"));
    const idFromName = vi.fn();

    const response = await worker.fetch(new Request("http://shell.test/ready", {
      headers: { authorization: "Bearer verified-token" },
    }), {
      FIREBASE_PROJECT_ID: "demo-project",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "1",
      CODEX_SHELL: { idFromName },
    } as never);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "SHELL_CONFIGURATION_ERROR" });
    expect(idFromName).not.toHaveBeenCalled();
  });

  it("routes public requests by verified uid only after validating model credentials", async () => {
    verifyAuthorization.mockResolvedValue(firebaseUser("verified-user"));
    const objectId = { name: "" };
    const routedRequests: Request[] = [];
    const env = {
      FIREBASE_PROJECT_ID: "demo-project",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "1",
      CODEX_API_KEY: "provider-key",
      CODEX_SHELL: {
        idFromName(shard: string) {
          objectId.name = shard;
          return objectId;
        },
        get(id: typeof objectId) {
          return {
            async fetch(request: Request) {
              expect(id.name).toMatch(/^user-[a-f0-9]{64}$/u);
              routedRequests.push(request);
              return Response.json({ routed: true });
            },
          };
        },
      },
    };
    const request = new Request("http://shell.test/ready", {
      headers: { authorization: "Bearer verified-token" },
    });

    const response = await worker.fetch(request, env as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ routed: true });
    expect(routedRequests).toEqual([request]);
    expect(verifyAuthorization).toHaveBeenCalledWith("Bearer verified-token", "demo-project");
  });

  it("holds a Queue message until its run ends and then acknowledges it", async () => {
    let finish!: () => void;
    const executeQueuedRun = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { message, delivered, shards } = deliver("runs", {
      executeQueuedRun: (runId: string) => CodexShell.prototype.executeQueuedRun.call({ core: { executeQueuedRun } } as never, runId),
    });
    await vi.waitFor(() => expect(executeQueuedRun).toHaveBeenCalledExactlyOnceWith("run-1"));
    expect(message.ack).not.toHaveBeenCalled();
    finish();
    await delivered;
    expect(shards).toEqual([SHARD]);
    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
  });

  it("acknowledges malformed Queue messages without routing them", async () => {
    const { message, delivered, shards } = deliver("runs", {}, { body: { version: 1, shard: "unsigned-user", runId: "run-1", extra: true } });
    await delivered;
    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
    expect(shards).toEqual([]);
  });

  it("hands exhausted runs of the dead letter queue to the terminalizer", async () => {
    const failExhaustedRun = vi.fn(async () => undefined);
    const { message, delivered } = deliver("runs-dlq", { failExhaustedRun });
    await delivered;
    expect(failExhaustedRun).toHaveBeenCalledExactlyOnceWith("run-1");
    expect(message.ack).toHaveBeenCalledOnce();
  });

  it.each([
    ["runs", "executeQueuedRun", 1, 5],
    ["runs", "executeQueuedRun", 20, 300],
    ["runs-dlq", "failExhaustedRun", 20, 60],
  ])("retries a failed delivery of %s through %s, attempt %i, after %i seconds", async (queue, method, attempts, delaySeconds) => {
    const { message, delivered } = deliver(queue, { [method]: async () => { throw new Error("temporary DO outage"); } }, { attempts });
    await delivered;
    expect(message.ack).not.toHaveBeenCalled();
    expect(message.retry).toHaveBeenCalledExactlyOnceWith({ delaySeconds });
  });
});

const SHARD = `user-${"a".repeat(64)}`;

/** Delivers one message to a shard that has only the given methods. */
function deliver(queue: string, shard: object, overrides: object = {}) {
  const message = { id: "message-1", timestamp: new Date(), attempts: 1, body: { version: 1, shard: SHARD, runId: "run-1" }, ack: vi.fn(), retry: vi.fn(), ...overrides };
  const shards: string[] = [];
  const delivered = worker.queue({ queue, messages: [message] } as never, {
    ANIFY_CODEX_RUN_DLQ_NAME: "runs-dlq",
    CODEX_SHELL: { idFromName: (name: string) => { shards.push(name); return name; }, get: () => shard },
  } as never);
  return { message, delivered, shards };
}

function firebaseUser(uid: string) {
  return {
    uid,
    firebaseIdToken: "verified-token",
    firebaseIdTokenExpiresAt: 4_102_444_800,
  };
}
