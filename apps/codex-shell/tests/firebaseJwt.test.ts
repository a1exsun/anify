import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, expect, it, vi } from "vitest";
import { verifyFirebaseAuthorizationHeader } from "../src/worker/firebaseJwt.js";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const keys = [{ ...await exportJWK(publicKey), alg: "RS256", kid: "test" }];
vi.stubGlobal("fetch", async () => Response.json({ keys }));
afterAll(() => vi.unstubAllGlobals());

it("leaves the check of a token to @anify/firebase-auth and answers 401, or 403 for an email to verify", async () => {
  const exp = Math.floor(Date.now() / 1000) + 300;
  const sign = (email_verified: boolean) => new SignJWT({ email: "user@example.test", email_verified, exp })
    .setProtectedHeader({ alg: "RS256", kid: "test" }).setSubject("user-123")
    .setIssuer("https://securetoken.google.com/demo-project").setAudience("demo-project").sign(privateKey);
  const verify = (authorization: string | null) => verifyFirebaseAuthorizationHeader(authorization, "demo-project");
  const token = await sign(true);
  await expect(verify(`Bearer ${token}`)).resolves.toEqual({ uid: "user-123", firebaseIdToken: token, firebaseIdTokenExpiresAt: exp });
  for (const refused of [null, token, "Bearer garbage"]) await expect(verify(refused)).rejects.toMatchObject({ statusCode: 401 });
  await expect(verify(`Bearer ${await sign(false)}`)).rejects.toMatchObject({ message: "EMAIL_NOT_VERIFIED", statusCode: 403 });
});
