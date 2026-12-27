import { EMAIL_NOT_VERIFIED, verifyFirebaseToken } from "@anify/firebase-auth";
import type { FirebaseUser } from "../shared/types.js";

export async function verifyFirebaseAuthorizationHeader(
  authorization: string | null,
  projectId: string,
): Promise<FirebaseUser> {
  if (!authorization?.startsWith("Bearer ")) {
    throw new AuthError("Missing bearer token.", 401);
  }
  const token = authorization.slice("Bearer ".length);
  try {
    const { uid, expiresAt } = await verifyFirebaseToken(token, projectId);
    return { uid, firebaseIdToken: token, firebaseIdTokenExpiresAt: expiresAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid Firebase token.";
    throw new AuthError(message, message === EMAIL_NOT_VERIFIED ? 403 : 401);
  }
}

class AuthError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}
