import { create } from 'zustand';

import type { AdventureEntryErrorCode } from './mutation-gate.ts';

/**
 * Why the player's last write was refused. Reading the real slot afterwards can close the panel or page
 * that asked, so the reason is kept here until the player dismisses it or acts again.
 */
export const useRefusalNotice = create<{ notice: { uid: string; code: AdventureEntryErrorCode } | null }>(() => ({ notice: null }));

/** Bound to the account that acted, so another account never sees it. */
export function showRefusal(uid: string, code: AdventureEntryErrorCode): void {
  useRefusalNotice.setState({ notice: { uid, code } });
}

export function dismissRefusal(): void {
  useRefusalNotice.setState({ notice: null });
}
