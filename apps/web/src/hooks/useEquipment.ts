import { useMemo } from 'react';
import { useSave } from '@/hooks/useSave';
import type {
  SaveEquipmentSlot,
  SaveInventoryEntry,
  SaveItemRarity,
} from '@/types/save';

export interface EquipmentInfo {
  id: string;
  name: string;
  type: SaveEquipmentSlot;
  rarity: SaveItemRarity;
  icon: string;
  stats: { name: string; value: number }[];
  description: string;
}

export function useEquipment() {
  const { save, isLoading } = useSave();

  const equipmentList: EquipmentInfo[] = useMemo(() => {
    return (save?.inventory ?? [])
      .filter((entry): entry is SaveInventoryEntry & { slot: SaveEquipmentSlot } => (
        entry.kind === 'equipment' && !!entry.slot
      ))
      .filter((entry, index, entries) => entries.findIndex((candidate) => candidate.itemId === entry.itemId) === index)
      .map((entry) => ({
        id: entry.itemId,
        name: entry.name,
        type: entry.slot,
        rarity: entry.rarity ?? 'common',
        icon: entry.icon ?? '🧩',
        stats: entry.stats ?? [],
        description: entry.description,
      }));
  }, [save?.inventory]);

  return {
    equipment: equipmentList,
    loading: isLoading,
  };
}
