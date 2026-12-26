// Sends requests to the emulators as a browser would, so that the rules decide. `node --run test` starts the emulators.
import assert from "node:assert/strict";
import test, { before } from "node:test";

const PROJECT = "demo-anify-billing";
const DATABASE = `projects/${PROJECT}/databases/(default)`;
const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/${DATABASE}/documents`;
const STORAGE = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${PROJECT}.appspot.com/o`;

/** The emulators accept unsigned ID tokens. */
function token(uid: string): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);

  return `${part({ alg: "none", typ: "JWT" })}.${part({
    aud: PROJECT,
    exp: now + 3600,
    iat: now,
    iss: `https://securetoken.google.com/${PROJECT}`,
    sub: uid,
    user_id: uid,
  })}.`;
}

function encode(value: unknown): object {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "number") return { integerValue: String(value) };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };

  return { mapValue: { fields: encodeFields(value as object) } };
}

function encodeFields(value: object): Record<string, object> {
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]));
}

/** "owner" is the emulator's administrator, whom the rules do not apply to. null is signed out. */
async function firestore(user: null | string, method: "create" | "delete" | "get" | "set", path: string, data: object = {}) {
  const headers = user === null ? {} : { authorization: `Bearer ${user === "owner" ? user : token(user)}` };
  const write = method === "create" || method === "set";
  const response = await fetch(`${FIRESTORE}/${path}${method === "create" ? "?currentDocument.exists=false" : ""}`, {
    method: write ? "PATCH" : method.toUpperCase(),
    headers,
    ...(write ? { body: JSON.stringify({ fields: encodeFields(data) }) } : {}),
  });

  await response.arrayBuffer();
  // A missing document that may be read is 404.
  assert.ok([200, 403, 404].includes(response.status), `${method} ${path}: ${response.status}`);

  return response.status !== 403;
}

const plan = (priceId: null | string, overageMeteredPriceId: null | string = null) => ({ overageMeteredPriceId, priceId });
const session = (tier: string, line_items: object[], extra: object = {}) => ({
  cancel_url: "https://example.com/account",
  line_items,
  metadata: { tier },
  mode: "subscription",
  success_url: "https://example.com/account?checkout=success",
  ...extra,
});
const flat = { price: "price_flat", quantity: 1 };
const metered = { price: "price_metered", quantity: 1 };
const overage = { price: "price_overage" };

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_STORAGE_EMULATOR_HOST, "start with node --run test");

  for (const [path, data] of Object.entries({
    "billing/config": { plans: { flat: plan("price_flat"), free: plan(null), minimal: { priceId: "price_flat" }, metered: plan("price_metered", "price_overage") } },
    "customers/alice": { stripeId: "cus_alice" },
    "customers/alice/checkout_sessions/existing": session("flat", [flat]),
    "customers/alice/subscriptions/sub": { status: "active" },
  })) assert.equal(await firestore("owner", "set", path, data), true);
});

test("customers read only their own Stripe documents and write none", async () => {
  for (const path of ["customers/alice", "customers/alice/subscriptions/sub", "customers/alice/checkout_sessions/existing"]) {
    assert.equal(await firestore("alice", "get", path), true, path);
    assert.equal(await firestore("bob", "get", path), false, path);
    assert.equal(await firestore(null, "get", path), false, path);
    assert.equal(await firestore("alice", "set", path, session("flat", [flat])), false, path);
    assert.equal(await firestore("alice", "delete", path), false, path);
  }
});

test("a checkout session buys exactly the configured prices of its tier", async () => {
  const create = (id: string, data: object, user: null | string = "alice") =>
    firestore(user, "create", `customers/alice/checkout_sessions/${id}`, data);

  assert.equal(await create("flat", session("flat", [flat])), true);
  assert.equal(await create("metered", session("metered", [metered, overage])), true);
  assert.equal(await create("minimal", session("minimal", [flat])), true);

  const { success_url: _, ...withoutSuccessUrl } = session("flat", [flat]);

  for (const [name, data] of Object.entries({
    "another price": session("flat", [{ price: "price_metered", quantity: 1 }]),
    "another quantity": session("flat", [{ price: "price_flat", quantity: 2 }]),
    "extra line": session("flat", [flat, overage]),
    "overage line of a plan without one": session("minimal", [flat, overage]),
    "missing overage line": session("metered", [metered]),
    "no lines": session("flat", []),
    "free tier": session("free", [{ price: null, quantity: 1 }]),
    "unknown tier": session("none", [flat]),
    "another mode": session("flat", [flat], { mode: "payment" }),
    "extra key": session("flat", [flat], { allow_promotion_codes: "yes" }),
    "extra metadata": session("flat", [flat], { metadata: { tier: "flat", uid: "bob" } }),
    "missing key": withoutSuccessUrl,
  })) assert.equal(await create("denied", data), false, name);

  assert.equal(await create("denied", session("flat", [flat]), "bob"), false);
  assert.equal(await create("denied", session("flat", [flat]), null), false);
});

test("signed-in users read the plans and nobody writes them", async () => {
  assert.equal(await firestore("alice", "get", "billing/config"), true);
  assert.equal(await firestore(null, "get", "billing/config"), false);
  assert.equal(await firestore("alice", "set", "billing/config", {}), false);
});

test("clients reach no document that belongs to the server", async () => {
  for (const path of [
    "tokenWallets/alice",
    "tokenUsageEvents/event",
    "redemptionCodes/code",
    "stripeWebhookEvents/evt",
    "stripeDeletedSubscriptions/sub",
    "users/alice",
    "users/alice/entitlementPeriods/period",
    "users/alice/quotaReservations/reservation",
    "unlisted/document",
  ]) {
    for (const method of ["get", "create", "delete"] as const) {
      assert.equal(await firestore("alice", method, path), false, `${method} ${path}`);
      assert.equal(await firestore(null, method, path), false, `${method} ${path}`);
    }
  }
});

async function upload(user: null | string, path: string, { size = 10, type = "image/png" } = {}) {
  const response = await fetch(`${STORAGE}?uploadType=media&name=${encodeURIComponent(path)}`, {
    method: "POST",
    headers: { "content-type": type, ...(user === null ? {} : { authorization: `Firebase ${token(user)}` }) },
    body: Buffer.alloc(size),
  });

  await response.arrayBuffer();
  assert.ok([200, 403].includes(response.status), `upload ${path}: ${response.status}`);

  return response.status === 200;
}

test("users upload only their own avatar, as an image of the size that Web produces", async () => {
  // The largest PNG of 512 x 512 pixels: 4 bytes per pixel and 1 per row, plus the headers.
  assert.equal(await upload("alice", "avatars/alice/avatar.png", { size: 512 * (512 * 4 + 1) + 1024 }), true);
  assert.equal(await upload("alice", "avatars/alice/avatar.jpg", { type: "image/jpeg" }), true);
  assert.equal((await fetch(`${STORAGE}/${encodeURIComponent("avatars/alice/avatar.png")}?alt=media`)).status, 200);

  assert.equal(await upload("alice", "avatars/alice/avatar.png", { size: 2 * 1024 * 1024 }), false);
  assert.equal(await upload("alice", "avatars/alice/avatar.png", { type: "text/html" }), false);
  assert.equal(await upload("alice", "avatars/alice/other.png"), false);
  assert.equal(await upload("bob", "avatars/alice/avatar.png"), false);
  assert.equal(await upload(null, "avatars/alice/avatar.png"), false);
});

test("nothing else in the bucket can be read or written", async () => {
  for (const path of ["worlds/cover.png", "worlds/alice/avatar.png", "avatars/avatar.png", "file.png"]) {
    assert.equal(await upload("alice", path), false, path);
    assert.equal((await fetch(`${STORAGE}/${encodeURIComponent(path)}?alt=media`)).status, 403, path);
  }
});
