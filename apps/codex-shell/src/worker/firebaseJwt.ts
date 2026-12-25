import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { FirebaseUser } from "../shared/types.js";

const FIREBASE_JWKS_URL = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
);

type JwtVerifyKey = Parameters<typeof jwtVerify>[1];

let remoteJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export async function verifyFirebaseAuthorizationHeader(
  authorization: string | null,
  projectId: string,
): Promise<FirebaseUser> {
  if (!authorization?.startsWith("Bearer ")) {
    throw new AuthError("Missing bearer token.", 401);
  }
  return verifyFirebaseJwt(authorization.slice("Bearer ".length), projectId);
}

async function verifyFirebaseJwt(token: string, projectId: string): Promise<FirebaseUser> {
  remoteJwks ??= createRemoteJWKSet(FIREBASE_JWKS_URL);
  return verifyFirebaseJwtWithKey(token, remoteJwks, projectId);
}

/** @internal Exported only to inject a deterministic verification key in tests. */
export async function verifyFirebaseJwtWithKey(
  token: string,
  key: JwtVerifyKey,
  projectId: string,
): Promise<FirebaseUser> {
  try {
    const result = await jwtVerify(token, key, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    return { ...firebaseUserFromPayload(result.payload), firebaseIdToken: token };
  } catch (error) {
    throw new AuthError(error instanceof Error ? error.message : "Invalid Firebase token.", 401);
  }
}

function firebaseUserFromPayload(payload: JWTPayload): FirebaseUser {
  const uid = typeof payload.sub === "string" ? payload.sub.trim() : "";
  if (!uid) {
    throw new AuthError("Firebase token is missing sub.", 401);
  }
  if (!Number.isSafeInteger(payload.exp) || (payload.exp ?? 0) <= 0) {
    throw new AuthError("Firebase token is missing exp.", 401);
  }
  const email = typeof payload.email === "string" ? payload.email : undefined;
  const user: FirebaseUser = {
    uid,
    firebaseIdTokenExpiresAt: payload.exp as number,
  };
  if (email) {
    user.email = email;
  }
  return user;
}

class AuthError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}
