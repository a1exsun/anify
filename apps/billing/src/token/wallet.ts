import { Timestamp } from "firebase-admin/firestore";

import type { TokenWallet } from "./types.ts";

const DEFAULT_HARD_LIMIT_USD = parseUsdEnv("TOKEN_HARD_LIMIT_USD_DEFAULT", 10);
const DEFAULT_INITIAL_TOPUP_TOKENS = 5000;

export function createTokenWallet(userId: string, now = new Date()): TokenWallet {
  const timestamp = Timestamp.fromDate(now);

  return {
    createdAt: timestamp,
    hardLimitUsd: DEFAULT_HARD_LIMIT_USD,
    lifetimeUsedTokens: 0,
    lifetimeUsedUsd: 0,
    softLimitUsd: null,
    topupBalanceTokens: DEFAULT_INITIAL_TOPUP_TOKENS,
    updatedAt: timestamp,
    userId,
  };
}

function parseUsdEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw ? Number.parseFloat(raw) : Number.NaN;

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
