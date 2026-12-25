import { SignJWT, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";
import { verifyFirebaseJwtWithKey } from "../src/worker/firebaseJwt.js";

describe("verifyFirebaseJwtWithKey", () => {
  it("returns uid and email from a valid Firebase-shaped JWT", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const token = await new SignJWT({ email: "user@example.com" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://securetoken.google.com/demo-project")
      .setAudience("demo-project")
      .setSubject("user-123")
      .setIssuedAt()
      .setExpirationTime(expiresAt)
      .sign(privateKey);

    await expect(verifyFirebaseJwtWithKey(token, publicKey, "demo-project")).resolves.toEqual({
      uid: "user-123",
      email: "user@example.com",
      firebaseIdToken: token,
      firebaseIdTokenExpiresAt: expiresAt,
    });
  });

  it("rejects a token for a different Firebase project", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://securetoken.google.com/other-project")
      .setAudience("other-project")
      .setSubject("user-123")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

    await expect(verifyFirebaseJwtWithKey(token, publicKey, "demo-project")).rejects.toThrow();
  });

  it("rejects a verified-shape token without an explicit expiry", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://securetoken.google.com/demo-project")
      .setAudience("demo-project")
      .setSubject("user-123")
      .setIssuedAt()
      .sign(privateKey);

    await expect(verifyFirebaseJwtWithKey(token, publicKey, "demo-project")).rejects.toThrow(/missing exp/u);
  });
});
