import { grantFreeTier } from "../billing/service.ts";
import { getEntitlementSummary } from "../entitlement/service.ts";
import type { EntitlementSummary } from "../entitlement/types.ts";
import { db } from "../firebaseAdmin.ts";

import type { TokenUsageEvent, TokenUsageSummary, TokenWallet } from "./types.ts";
import { createTokenWallet } from "./wallet.ts";

const EVENTS_COLLECTION = "tokenUsageEvents";
const WALLETS_COLLECTION = "tokenWallets";

export async function getOrCreateWallet(userId: string): Promise<TokenWallet> {
  const walletRef = db.collection(WALLETS_COLLECTION).doc(userId);
  const snapshot = await walletRef.get();

  if (snapshot.exists) {
    return snapshot.data() as TokenWallet;
  }

  // A user's first wallet is when Firebase first sees them. The grant is idempotent and comes first: a user who has a wallet
  // never gets here again, so a failure in between must leave no wallet.
  await grantFreeTier(userId);

  return await db.runTransaction(async (tx) => {
    // Another first request may have created the wallet in the meantime.
    const current = await tx.get(walletRef);

    if (current.exists) {
      return current.data() as TokenWallet;
    }

    const wallet = createTokenWallet(userId);

    tx.create(walletRef, wallet);

    return wallet;
  });
}

export async function getUsageSummary(userId: string): Promise<TokenUsageSummary> {
  const wallet = await getOrCreateWallet(userId);
  const entitlement = await getEntitlementSummary(userId, wallet.topupBalanceTokens);

  return walletWithEntitlement(wallet, entitlement);
}

export async function listUsageEvents(
  userId: string,
  limit: number,
  offset: number,
): Promise<{ items: TokenUsageEvent[]; total: number }> {
  const snapshot = await db
    .collection(EVENTS_COLLECTION)
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc")
    .get();
  const allEvents = snapshot.docs.map((doc) => doc.data() as TokenUsageEvent);

  return {
    items: allEvents.slice(offset, offset + limit),
    total: allEvents.length,
  };
}

function walletWithEntitlement(wallet: TokenWallet, entitlement: EntitlementSummary): TokenUsageSummary {
  return {
    ...wallet,
    entitlement,
  };
}
