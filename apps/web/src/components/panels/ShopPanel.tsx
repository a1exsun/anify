import { useState } from 'react';

import { ItemIcon } from '@/components/ui/ItemIcon';
import { GlassButton } from '@/components/ui/glass-card';
import { useWorld } from '@/contexts/WorldContext';
import { useDispatch } from '@/hooks/useDispatch';
import { DEFAULT_PLAYER, useSave } from '@/hooks/useSave';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import type { Item, ItemRarity } from '@/types/world-metadata';

const RARITY_STYLES: Record<ItemRarity, string> = {
  common: 'border-gray-500/50 bg-gray-500/10',
  uncommon: 'border-emerald-500/50 bg-emerald-500/10',
  rare: 'border-blue-500/50 bg-blue-500/10',
  epic: 'border-purple-500/50 bg-purple-500/10',
  legendary: 'border-amber-500/50 bg-amber-500/10',
};

export function ShopPanel() {
  const { t } = useAppI18n();
  const { currentWorld } = useWorld();
  const { dispatch, ready } = useDispatch();
  const { save } = useSave();
  const area = currentWorld?.areas.find((candidate) => candidate.id === save?.currentAreaId);
  const listedIds = new Set(area?.type === 'town' && !save?.battleState ? area.shopItemIds ?? [] : []);
  const items = (currentWorld?.items ?? []).filter((item) => listedIds.has(item.id) && Number.isSafeInteger(item.price) && item.price >= 0);
  const gold = (save?.player ?? DEFAULT_PLAYER).gold;
  const [buyingItemId, setBuyingItemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buyItem = async (item: Item) => {
    if (!ready || buyingItemId || gold < item.price) return;
    setBuyingItemId(item.id);
    setError(null);
    try {
      const result = await dispatch(`explore.buy ${item.id} 1`);
      if (!result.success) setError(result.message);
    } finally {
      setBuyingItemId(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="shop-panel">
      <div className="flex items-center justify-end gap-1 text-base">
        <span aria-hidden>🪙</span>
        <span className="font-medium text-amber-400" data-testid="shop-gold">
          {gold.toLocaleString()}
        </span>
      </div>

      {error && (
        <p className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-base text-red-200" role="alert">
          {error}
        </p>
      )}

      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
        {items.map((item) => {
          const isBuying = buyingItemId === item.id;
          const canAfford = gold >= item.price;
          return (
            <article
              key={item.id}
              className={cn('flex min-h-40 flex-col rounded-xl border p-3', RARITY_STYLES[item.rarity])}
              data-testid={`shop-item-${item.id}`}
            >
              <ItemIcon icon={item.icon} className="mx-auto mb-2" />
              <h3 className="truncate text-center text-base font-semibold text-white">{item.name}</h3>
              <p className="mt-1 line-clamp-2 flex-1 text-center text-base text-white/55">{item.description}</p>
              <div className="mt-2 flex items-center justify-center gap-1 text-base font-bold text-amber-400">
                <span aria-hidden>🪙</span>
                <span>{item.price}</span>
              </div>
              <GlassButton
                className="mt-2 w-full"
                data-testid={`shop-buy-${item.id}`}
                disabled={!ready || Boolean(buyingItemId) || !canAfford}
                size="sm"
                variant={canAfford ? 'primary' : 'secondary'}
                onClick={() => void buyItem(item)}
              >
                {isBuying ? t('panel.shop.purchasing') : t('panel.shop.purchase')}
              </GlassButton>
            </article>
          );
        })}
        {items.length === 0 && (
          <p className="col-span-full py-8 text-center text-base text-white/50">{t('panel.shop.empty')}</p>
        )}
      </div>
    </div>
  );
}
