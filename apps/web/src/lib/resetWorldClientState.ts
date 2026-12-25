import { useCharacterStore } from '../stores/characterStore.ts';
import { useMapStore } from '../stores/mapStore.ts';
import { useOutfitStore } from '../stores/outfitStore.ts';
import { usePanelStore } from '../stores/panelStore.ts';
import { clearAdventureSessionCache, clearPersistedWorldState } from './reset-world-storage.ts';

function getLocalStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    return localStorage;
  } catch {
    return null;
  }
}

export function resetWorldClientState(options: {
  clearMessages?: () => void;
} = {}): void {
  options.clearMessages?.();

  useCharacterStore.setState({ activeCharacterId: null });
  useOutfitStore.setState({ equippedByCharacter: {} });
  useMapStore.getState().reset();
  usePanelStore.setState({ activePanel: null, isOpen: false });
  clearPersistedWorldState(getLocalStorage());
  clearAdventureSessionCache(getSessionStorage());
}

function getSessionStorage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') {
      return null;
    }

    return sessionStorage;
  } catch {
    return null;
  }
}
