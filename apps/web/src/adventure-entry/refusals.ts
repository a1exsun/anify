import { ApiRequestError } from '../lib/api-error.ts';
import { AdventureEntryError, type AdventureEntryErrorCode } from './mutation-gate.ts';

const ENGINE_REFUSALS: Record<string, AdventureEntryErrorCode> = {
  companion_not_found: 'unavailable',
  world_not_available: 'unavailable',
  world_revision_conflict: 'worldChanged',
  adventure_active: 'leaveFirst',
  pending_turn: 'turnRunning',
  adventure_mismatch: 'outOfSync',
  active_slot_mismatch: 'outOfSync',
  slot_changed: 'outOfSync',
  invalid_companion: 'invalidCompanion',
  companion_limit: 'companionLimit',
  adventure_session_changed: 'sessionChanged',
  media_not_ready: 'mediaNotReady',
  media_not_found: 'mediaMissing',
  media_unavailable: 'mediaUnavailable',
};

/** Names the refusals the player can act on; anything else is shown as a failed request. */
export function errorCode(error: unknown): AdventureEntryErrorCode | undefined {
  if (error instanceof AdventureEntryError) return error.code;
  if (!(error instanceof ApiRequestError)) return undefined;
  const refusal = (error.payload as { error?: unknown } | null)?.error;
  return typeof refusal === 'string' ? ENGINE_REFUSALS[refusal] : undefined;
}
