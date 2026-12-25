import type { CoreSaveData } from '@/types/engine';

export function normalizeEngineSave(save: null): null;
export function normalizeEngineSave(save: CoreSaveData): CoreSaveData;
export function normalizeEngineSave(save: CoreSaveData | null): CoreSaveData | null;
export function normalizeEngineSave(save: CoreSaveData | null): CoreSaveData | null {
  if (save === null) {
    return null;
  }

  return save;
}
