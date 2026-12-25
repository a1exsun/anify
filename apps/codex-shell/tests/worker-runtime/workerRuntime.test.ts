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
    const index = await worker.fetch(new Request("http://shell.test/"), env as never);
    expect(index.status).toBe(200);
    const indexText = await index.text();
    expect(indexText).toContain("POST /v1/runs - Queue a Codex run");
    expect(indexText).toContain("DELETE /v1/user-data - Delete the authenticated user's shell data");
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
    await expect(response.json()).resolves.toMatchObject({
      code: "ANIFY_LOGIN_REQUIRED",
      loginUrl: "https://preview.anify.ai/login",
    });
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

  it("awaits one typed shard RPC and acknowledges a valid Queue delivery", async () => {
    const calls: Array<{ shard: string; runId: string }> = [];
    const ack = vi.fn();
    const retry = vi.fn();
    const objectId = { name: "" };
    const env = {
      CODEX_SHELL: {
        idFromName(shard: string) {
          objectId.name = shard;
          return objectId;
        },
        get(id: typeof objectId) {
          return {
            async executeQueuedRun(runId: string) {
              calls.push({ shard: id.name, runId });
            },
          };
        },
      },
    };
    const message = {
      id: "message-1",
      timestamp: new Date(),
      attempts: 1,
      body: { version: 1, shard: `user-${"a".repeat(64)}`, runId: "run-1" },
      ack,
      retry,
    };

    await worker.queue({ queue: "runs", messages: [message] } as never, env as never);

    expect(calls).toEqual([{ shard: `user-${"a".repeat(64)}`, runId: "run-1" }]);
    expect(ack).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
  });

  it("acknowledges malformed Queue messages without routing them", async () => {
    const ack = vi.fn();
    const retry = vi.fn();
    const get = vi.fn();
    const message = {
      id: "message-invalid",
      timestamp: new Date(),
      attempts: 1,
      body: { version: 1, shard: "unsigned-user", runId: "run-1", extra: true },
      ack,
      retry,
    };

    await worker.queue({ queue: "runs", messages: [message] } as never, {
      CODEX_SHELL: { get },
    } as never);

    expect(ack).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("retries primary Queue RPC failures with capped exponential delay", async () => {
    const retry = vi.fn();
    const message = {
      id: "message-primary-failure",
      timestamp: new Date(),
      attempts: 20,
      body: { version: 1, shard: `user-${"c".repeat(64)}`, runId: "run-primary" },
      ack: vi.fn(),
      retry,
    };
    const objectId = { name: "" };
    const env = {
      CODEX_SHELL: {
        idFromName(shard: string) {
          objectId.name = shard;
          return objectId;
        },
        get() {
          return {
            async executeQueuedRun() {
              throw new Error("temporary DO outage");
            },
          };
        },
      },
    };

    await worker.queue({ queue: "runs", messages: [message] } as never, env as never);

    expect(message.ack).not.toHaveBeenCalled();
    expect(retry).toHaveBeenCalledWith({ delaySeconds: 300 });
  });

  it("routes DLQ deliveries to the typed terminalizer and retries terminalizer failures", async () => {
    const exhausted: string[] = [];
    const ack = vi.fn();
    const retry = vi.fn();
    let fail = false;
    const objectId = { name: "" };
    const env = {
      ANIFY_CODEX_RUN_DLQ_NAME: "runs-dlq",
      CODEX_SHELL: {
        idFromName(shard: string) {
          objectId.name = shard;
          return objectId;
        },
        get() {
          return {
            async failExhaustedRun(runId: string) {
              if (fail) throw new Error("temporary DO outage");
              exhausted.push(runId);
            },
          };
        },
      },
    };
    const message = {
      id: "message-dlq",
      timestamp: new Date(),
      attempts: 1,
      body: { version: 1, shard: `user-${"b".repeat(64)}`, runId: "run-dlq" },
      ack,
      retry,
    };

    await worker.queue({ queue: "runs-dlq", messages: [message] } as never, env as never);
    expect(exhausted).toEqual(["run-dlq"]);
    expect(ack).toHaveBeenCalledOnce();

    fail = true;
    ack.mockClear();
    await worker.queue({ queue: "runs-dlq", messages: [message] } as never, env as never);
    expect(ack).not.toHaveBeenCalled();
    expect(retry).toHaveBeenLastCalledWith({ delaySeconds: 60 });
  });
});

function firebaseUser(uid: string) {
  return {
    uid,
    firebaseIdToken: "verified-token",
    firebaseIdTokenExpiresAt: 4_102_444_800,
  };
}
