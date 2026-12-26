import { createHash } from "node:crypto";

import { Timestamp } from "firebase-admin/firestore";

import { db } from "../firebaseAdmin.ts";
import type { TokenWallet } from "../token/types.ts";
import { createTokenWallet } from "../token/wallet.ts";

import type {
  EntitlementHttpErrorShape,
  EntitlementPeriodDocument,
  EntitlementPeriodSummary,
  EntitlementStatus,
  EntitlementSummary,
  RedemptionCodeDocument,
  RedemptionErrorCode,
  RedemptionResult,
} from "./types.ts";

const DEFAULT_MONTHLY_CARD_QUOTA_TOKENS = parsePositiveIntegerEnv("MONTHLY_CARD_QUOTA_TOKENS", 1_000_000);
const MONTHLY_CARD_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const REDEMPTION_CODES_COLLECTION = "redemptionCodes";
const USER_ENTITLEMENT_PERIODS_COLLECTION = "entitlementPeriods";
const USERS_COLLECTION = "users";

interface PeriodWithId {
  data: EntitlementPeriodDocument;
  id: string;
}

export class EntitlementHttpError extends Error {
  public readonly code: RedemptionErrorCode;
  public readonly status: number;

  public constructor(status: number, code: RedemptionErrorCode, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }

  public toResponse(): EntitlementHttpErrorShape {
    return {
      code: this.code,
      message: this.message,
      status: this.status,
    };
  }
}

export function addMonthlyCardDuration(date: Date): Date {
  return new Date(date.getTime() + MONTHLY_CARD_DURATION_MS);
}

export function buildEntitlementSummary(
  userId: string,
  periods: PeriodWithId[],
  now: Date,
  topupRemainingTokens: number,
): EntitlementSummary {
  const summaries = periods
    .map((period) => periodToSummary(period.id, period.data, now))
    .sort((left, right) => {
      const leftStart = Date.parse(left.periodStart);
      const rightStart = Date.parse(right.periodStart);

      return leftStart - rightStart;
    });
  // Choose a usable non-free grant first without changing the timeline or consuming another grant.
  const activePeriod =
    summaries.find((period) => period.status === "active" && period.source !== "free_tier") ??
    summaries.find((period) => period.status === "active") ??
    summaries.find((period) => period.status === "exhausted") ??
    null;
  const nextScheduledPeriod = summaries.find((period) => period.status === "scheduled") ?? null;

  return {
    activePeriod,
    monthlyQuotaTokens: activePeriod?.quotaTokens ?? 0,
    monthlyRemainingTokens: activePeriod?.remainingTokens ?? 0,
    monthlyUsedTokens: activePeriod?.usedTokens ?? 0,
    nextEntitlementStart: nextScheduledPeriod?.periodStart ?? null,
    periods: summaries,
    topupRemainingTokens,
    userId,
  };
}

export function buildRedemptionCodeId(code: string): string {
  const normalizedCode = normalizeRedemptionCode(code);

  if (!normalizedCode) {
    throw new EntitlementHttpError(400, "code-missing", "Enter a redemption code.");
  }

  return createHash("sha256").update(normalizedCode).digest("hex");
}

export function deriveEntitlementStatus(period: EntitlementPeriodDocument, now: Date): EntitlementStatus {
  const periodStart = period.periodStart.toDate();
  const periodEnd = period.periodEnd.toDate();

  if (period.revokedAt) {
    return "expired";
  }

  if (now < periodStart) {
    return "scheduled";
  }

  if (now >= periodEnd) {
    return "expired";
  }

  if (period.usedTokens >= period.quotaTokens) {
    return "exhausted";
  }

  return "active";
}

export async function getEntitlementSummary(userId: string, topupRemainingTokens: number): Promise<EntitlementSummary> {
  const now = new Date();
  const nowTs = Timestamp.fromDate(now);
  const snapshot = await userEntitlementPeriodsCollection(userId).where("periodEnd", ">", nowTs).get();
  const periods = snapshot.docs.map((doc) => ({
    data: doc.data() as EntitlementPeriodDocument,
    id: doc.id,
  }));

  return buildEntitlementSummary(userId, periods, now, topupRemainingTokens);
}

export function normalizeRedemptionCode(code: string): string {
  return code.trim().replace(/\s+/gu, "").toUpperCase();
}

export function periodToSummary(
  periodId: string,
  period: EntitlementPeriodDocument,
  now: Date,
): EntitlementPeriodSummary {
  const status = deriveEntitlementStatus(period, now);

  return {
    periodEnd: period.periodEnd.toDate().toISOString(),
    periodId,
    periodStart: period.periodStart.toDate().toISOString(),
    quotaTokens: period.quotaTokens,
    remainingTokens: Math.max(0, period.quotaTokens - period.usedTokens),
    source: period.source,
    status,
    usedTokens: period.usedTokens,
  };
}

export async function redeemMonthlyCardCode(userId: string, code: string): Promise<RedemptionResult> {
  const codeId = buildRedemptionCodeId(code);
  const codeRef = db.collection(REDEMPTION_CODES_COLLECTION).doc(codeId);
  const walletRef = db.collection("tokenWallets").doc(userId);
  const periodsCollection = userEntitlementPeriodsCollection(userId);

  return await db.runTransaction(async (tx) => {
    const now = new Date();
    const nowTs = Timestamp.fromDate(now);
    const activePeriodsQuery = periodsCollection.where("periodEnd", ">", nowTs);
    const [codeSnap, activePeriodsSnap, walletSnap] = await Promise.all([
      tx.get(codeRef),
      tx.get(activePeriodsQuery),
      tx.get(walletRef),
    ]);

    if (!codeSnap.exists) {
      throw new EntitlementHttpError(404, "code-invalid", "Redemption code is invalid.");
    }

    const codeDoc = codeSnap.data() as RedemptionCodeDocument;

    if (codeDoc.usedAt || codeDoc.usedBy) {
      throw new EntitlementHttpError(409, "code-used", "Redemption code has already been used.");
    }

    const activePeriods = activePeriodsSnap.docs.map((doc) => ({
      data: doc.data() as EntitlementPeriodDocument,
      id: doc.id,
    }));
    const latestPeriodEnd = activePeriods.reduce<Date | null>((latest, period) => {
      // A card runs beside the free tier, or a new user could not use it for a month.
      if (period.data.source === "free_tier") {
        return latest;
      }

      const periodEnd = period.data.periodEnd.toDate();

      if (latest === null || periodEnd > latest) {
        return periodEnd;
      }

      return latest;
    }, null);
    const periodStart = latestPeriodEnd && latestPeriodEnd > now ? latestPeriodEnd : now;
    const periodEnd = addMonthlyCardDuration(periodStart);
    const periodRef = periodsCollection.doc();
    const quotaTokens = codeDoc.quotaTokens ?? DEFAULT_MONTHLY_CARD_QUOTA_TOKENS;

    if (!Number.isSafeInteger(quotaTokens) || quotaTokens <= 0) {
      // A mistake of the operator: the code stays unused until the document is repaired.
      throw new Error(`redemptionCodes/${codeId} has a quotaTokens that is not a positive integer.`);
    }

    const periodDoc: EntitlementPeriodDocument = {
      createdAt: nowTs,
      periodEnd: Timestamp.fromDate(periodEnd),
      periodStart: Timestamp.fromDate(periodStart),
      quotaTokens,
      source: "redemption_code",
      sourceCodeId: codeId,
      updatedAt: nowTs,
      usedTokens: 0,
      userId,
    };

    tx.set(periodRef, periodDoc);
    tx.set(
      codeRef,
      {
        entitlementPeriodPath: periodRef.path,
        usedAt: nowTs,
        usedBy: userId,
      },
      { merge: true },
    );

    const wallet = walletSnap.exists ? (walletSnap.data() as TokenWallet) : createTokenWallet(userId, now);

    if (!walletSnap.exists) {
      tx.set(walletRef, wallet);
    }

    const allPeriods = [...activePeriods, { data: periodDoc, id: periodRef.id }];
    const topupRemainingTokens = wallet.topupBalanceTokens;
    const entitlement = buildEntitlementSummary(userId, allPeriods, now, topupRemainingTokens);
    const period = periodToSummary(periodRef.id, periodDoc, now);

    return { codeId, entitlement, period };
  });
}

function parsePositiveIntegerEnv(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function userEntitlementPeriodsCollection(userId: string) {
  return db.collection(USERS_COLLECTION).doc(userId).collection(USER_ENTITLEMENT_PERIODS_COLLECTION);
}
