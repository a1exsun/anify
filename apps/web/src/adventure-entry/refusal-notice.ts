import { create } from 'zustand';

import type { Refusal } from '../types/engine.ts';
import type { AdventureEntryErrorCode } from './mutation-gate.ts';

export type RefusalReason = { code: AdventureEntryErrorCode } | { refusal: Refusal; item: string };

/**
 * Why the player's last write was refused. Reading the real slot afterwards can close the panel or page
 * that asked, so the reason is kept here until the player dismisses it or acts again.
 */
export const useRefusalNotice = create<{ notice: ({ uid: string } & RefusalReason) | null }>(() => ({ notice: null }));

/** Bound to the account that acted, so another account never sees it. */
export function showRefusal(uid: string, code: AdventureEntryErrorCode): void {
  useRefusalNotice.setState({ notice: { uid, code } });
}

/** For a refused command. `item` is the name of the item the refusal is about, if any. */
export function showEngineRefusal(uid: string, refusal: Refusal, item: string): void {
  useRefusalNotice.setState({ notice: { uid, refusal, item } });
}

export function dismissRefusal(): void {
  useRefusalNotice.setState({ notice: null });
}
