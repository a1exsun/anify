import { SignJWT, generateKeyPair } from "jose";
import { expect, it } from "vitest";
import { verifyFirebaseJwtWithKey } from "../src/worker/firebaseJwt.js";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const EXPIRES_AT = Math.floor(Date.now() / 1000) + 300;

const sign = (project: string, claims: object) => new SignJWT({ ...claims })
  .setProtectedHeader({ alg: "RS256" })
  .setIssuer(`https://securetoken.google.com/${project}`)
  .setAudience(project)
  .setIssuedAt()
  .sign(privateKey);

it("returns the uid from a valid Firebase-shaped JWT", async () => {
  const token = await sign("demo-project", { sub: "user-123", exp: EXPIRES_AT });
  await expect(verifyFirebaseJwtWithKey(token, publicKey, "demo-project")).resolves.toEqual({
    uid: "user-123",
    firebaseIdToken: token,
    firebaseIdTokenExpiresAt: EXPIRES_AT,
  });
});

it.each([
  ["for a different Firebase project", "other-project", { sub: "user-123", exp: EXPIRES_AT }],
  ["that has expired", "demo-project", { sub: "user-123", exp: EXPIRES_AT - 600 }],
  ["without an expiry", "demo-project", { sub: "user-123" }],
  ["without a user", "demo-project", { exp: EXPIRES_AT }],
])("rejects a token %s", async (_name, project, claims) => {
  await expect(verifyFirebaseJwtWithKey(await sign(project, claims), publicKey, "demo-project")).rejects.toMatchObject({ statusCode: 401 });
});
