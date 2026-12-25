import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { warmCodexShellForUser } from "../src/lib/codex-shell/warmup.ts";

beforeEach(async () => { await warmCodexShellForUser(null, async () => {}); });

test("warms only authenticated users and deduplicates repeated auth notifications", async () => {
  const fetchMock = mock.fn(async (_token: string, _signal: AbortSignal) => {});
  await warmCodexShellForUser(null, fetchMock);
  assert.equal(fetchMock.mock.callCount(), 0);

  const getIdToken = mock.fn(async () => "user-token");
  const user = { uid: "alice", getIdToken };
  await Promise.all([warmCodexShellForUser(user, fetchMock), warmCodexShellForUser(user, fetchMock)]);
  await warmCodexShellForUser(user, fetchMock);
  assert.equal(getIdToken.mock.callCount(), 1);
  assert.equal(fetchMock.mock.callCount(), 1);
  const [token, signal] = fetchMock.mock.calls[0].arguments;
  assert.equal(token, "user-token");
  assert.ok(signal instanceof AbortSignal);

  await warmCodexShellForUser({ uid: "bob", getIdToken: async () => "bob-token" }, fetchMock);
  await warmCodexShellForUser(null, fetchMock);
  await warmCodexShellForUser(user, fetchMock);
  assert.equal(fetchMock.mock.callCount(), 3);
});

test("does not warm an account that signed out while its token was loading", async () => {
  const fetchMock = mock.fn(async () => {});
  let resolveToken!: (token: string) => void;
  const token = new Promise<string>((resolve) => { resolveToken = resolve; });
  const warming = warmCodexShellForUser({ uid: "alice", getIdToken: () => token }, fetchMock);
  await warmCodexShellForUser(null, fetchMock);
  resolveToken("old-token");
  await warming;
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("warmup failures are non-blocking and do not trigger repeated attempts", async () => {
  const fetchMock = mock.fn(async () => { throw new Error("offline"); });
  const user = { uid: "alice", getIdToken: async () => "token" };
  await assert.doesNotReject(warmCodexShellForUser(user, fetchMock));
  await warmCodexShellForUser(user, fetchMock);
  assert.equal(fetchMock.mock.callCount(), 1);
  await assert.doesNotReject(warmCodexShellForUser({
    uid: "bob", getIdToken: async () => { throw new Error("token unavailable"); },
  }, fetchMock));
  assert.equal(fetchMock.mock.callCount(), 1);
});
