import { useMapStore } from '../stores/mapStore.ts';
import { clearAdventureSessionCache } from './reset-world-storage.ts';

/** Drop browser state that belongs to one account, world and companion before showing another. */
export function clearAdventureClientState(): void {
  useMapStore.getState().reset();
  clearAdventureSessionCache(typeof sessionStorage === 'undefined' ? null : sessionStorage);
}
