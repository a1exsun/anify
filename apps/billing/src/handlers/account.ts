import type { Request, Response } from "express";
import * as logger from "firebase-functions/logger";

import { authenticateFirebaseRequest, AuthHttpError, sendAuthError } from "../security/auth.ts";
import { getUsageSummary, listUsageEvents } from "../token/service.ts";

import { serializeUsageEvent, serializeUsageSummaryResponse } from "./usage-response.ts";

export async function getAccountUsageEventsHandler(req: Request, res: Response): Promise<void> {
  try {
    const context = await authenticateFirebaseRequest(req);
    const limit = readPositiveInteger(req.query.limit, 20);
    const offset = readPositiveInteger(req.query.offset, 0);
    const result = await listUsageEvents(context.userId, limit, offset);

    res.status(200).json({
      items: result.items.map(serializeUsageEvent),
      total: result.total,
      userId: context.userId,
    });
  } catch (error) {
    sendUsageError(res, error, "getAccountUsageEventsHandler");
  }
}

export async function getAccountUsageSummaryHandler(req: Request, res: Response): Promise<void> {
  try {
    const context = await authenticateFirebaseRequest(req);
    const summary = await getUsageSummary(context.userId);

    res.status(200).json(serializeUsageSummaryResponse(summary));
  } catch (error) {
    sendUsageError(res, error, "getAccountUsageSummaryHandler");
  }
}

function readPositiveInteger(value: unknown, fallback: number): number {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function sendUsageError(res: Response, error: unknown, context: string): void {
  if (error instanceof AuthHttpError) {
    sendAuthError(res, error);

    return;
  }

  logger.error(`[${context}]`, error);
  res.status(500).json({ code: "usage-unavailable", message: "Account usage is temporarily unavailable." });
}
