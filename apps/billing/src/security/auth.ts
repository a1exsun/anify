import type { Request, Response } from "express";

import { adminAuth } from "../firebaseAdmin.ts";

export interface AuthenticatedRequestContext {
  userId: string;
}

export class AuthHttpError extends Error {
  public readonly code: string;
  public readonly status: number;

  public constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function authenticateFirebaseRequest(req: Request): Promise<AuthenticatedRequestContext> {
  const token = extractBearerToken(req);

  try {
    const decoded = await adminAuth.verifyIdToken(token);

    return { userId: decoded.uid };
  } catch {
    throw new AuthHttpError(401, "unauthorized", "Invalid or expired bearer token.");
  }
}

export function extractBearerToken(req: Pick<Request, "headers"> | { headers: Record<string, unknown> }): string {
  const headers = req.headers as Record<string, unknown>;
  const authorizationHeader = headers.authorization ?? headers.Authorization;

  if (typeof authorizationHeader !== "string" || !authorizationHeader.startsWith("Bearer ")) {
    throw new AuthHttpError(401, "unauthorized", "Missing bearer token.");
  }

  const token = authorizationHeader.slice(7).trim();

  if (!token) {
    throw new AuthHttpError(401, "unauthorized", "Missing bearer token.");
  }

  return token;
}

export function sendAuthError(res: Response, error: AuthHttpError): void {
  res.status(error.status).json({
    code: error.code,
    error: error.message,
  });
}
