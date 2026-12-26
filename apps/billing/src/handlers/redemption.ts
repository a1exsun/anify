import type { Request, Response } from "express";
import * as logger from "firebase-functions/logger";

import { EntitlementHttpError, redeemMonthlyCardCode } from "../entitlement/service.ts";
import { authenticateFirebaseRequest, AuthHttpError, sendAuthError } from "../security/auth.ts";
import { getOrCreateWallet } from "../token/service.ts";

class RedemptionHttpError extends Error {
  public readonly code: string;
  public readonly status: number;

  public constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function redeemCodeHandler(req: Request, res: Response): Promise<void> {
  try {
    const context = await authenticateFirebaseRequest(req);
    const body = readBodyRecord(req.body);
    const code = readRequiredCode(body.code);

    // Create the wallet (and grant the free tier) first, so a first-ever redemption does not skip it.
    await getOrCreateWallet(context.userId);
    const result = await redeemMonthlyCardCode(context.userId, code);

    res.status(200).json({
      entitlement: result.entitlement,
      period: result.period,
      success: true,
      userId: context.userId,
    });
  } catch (error) {
    sendRedemptionError(res, error, "redeemCodeHandler");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readBodyRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new RedemptionHttpError(400, "invalid-body", "Request body must be a JSON object.");
  }

  return value;
}

function readRequiredCode(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new EntitlementHttpError(400, "code-missing", "Enter a redemption code.");
  }

  return value.trim();
}

function sendRedemptionError(res: Response, error: unknown, context: string): void {
  if (error instanceof AuthHttpError) {
    sendAuthError(res, error);

    return;
  }

  if (error instanceof EntitlementHttpError || error instanceof RedemptionHttpError) {
    res.status(error.status).json({
      code: error.code,
      error: error.message,
    });

    return;
  }

  logger.error(`[${context}] Error:`, error);
  res.status(500).json({
    code: "internal-error",
    error: "Unexpected server error.",
  });
}
