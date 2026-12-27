import type { Item } from '@anify/module-contract';

import { useWorld } from '@/contexts/WorldContext';
import { useSave } from '@/hooks/useSave';

/** What the shop at the player's place sells, as Engine decides it. Empty where there is no shop, in a battle and in an adventure. */
export function useTownShop(): (Item & { price: number })[] {
  const { currentWorld } = useWorld();
  const { save } = useSave();
  const area = currentWorld?.areas.find((candidate) => candidate.id === save?.currentAreaId);
  if (area?.type !== 'town' || save?.battleState || save?.adventure) return [];
  const ids = new Set(area.shopItemIds);
  return (currentWorld?.items ?? []).filter((item): item is Item & { price: number } => ids.has(item.id) && item.price !== undefined);
}
