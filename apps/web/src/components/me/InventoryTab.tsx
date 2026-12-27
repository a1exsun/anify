import { useNavigate } from '@tanstack/react-router';
import { usePanelStore } from '@/stores/panelStore';
import { useMemo, useState } from 'react';
import { GlassCard, GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import { ItemIcon } from '@/components/ui/ItemIcon';
import { useSave } from '@/hooks/useSave';
import { useGmConversation } from '@/contexts/GmConversationContext';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';
import { parseCodexOutput } from '@/lib/codex-shell/output';
import { useDispatch } from '@/hooks/useDispatch';
import type { InventorySubTabId } from './MeTabs';
import type { SaveInventoryEntry } from '@/types/save';

interface InventoryTabProps {
  subTab: InventorySubTabId;
}

function getSubTabForEntry(entry: SaveInventoryEntry): InventorySubTabId {
  if (entry.kind === 'equipment') return 'equipment';
  if (entry.kind === 'consumable') return 'consumable';
  if (entry.kind === 'material') return 'material';
  return 'other';
}

function getTagKey(entry: SaveInventoryEntry): string {
  if (entry.kind === 'equipment' && entry.slot) return `me.equipment.slot.${entry.slot}`;
  return `me.inventory.kind.${entry.kind}`;
}

export function InventoryTab({ subTab }: InventoryTabProps) {
  const { t } = useAppI18n();
  const { save } = useSave();
  const inventory = save?.inventory ?? [];
  const { dispatchExplained, ready } = useDispatch();
  const gm = useGmConversation();
  const navigate = useNavigate();
  const [itemResult, setItemResult] = useState<string | null>(null);
  const [usingItemId, setUsingItemId] = useState<string | null>(null);

  const items = useMemo(() => {
    return inventory
      .filter((entry) => getSubTabForEntry(entry) === subTab)
      .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
  }, [inventory, subTab]);

  const handleUse = async (itemId: string) => {
    if (!gm.ready || gm.streaming || usingItemId) return;
    setUsingItemId(itemId);
    setItemResult(null);
    try {
      const entry = inventory.find(item => item.itemId === itemId);
      const run = await gm.useItem(itemId, entry?.name ?? itemId, () => {
        if (!save?.adventure) return;
        usePanelStore.getState().closePanel();
        void navigate({ to: '/adventure', search: { world: save.worldId, area: save.adventure.areaId } });
      });
      if (run) setItemResult(parseCodexOutput(run.finalResponse ?? run.error ?? '').text);
    } catch (error) {
      // Leaving the page of an ended adventure resets the GM conversation, which aborts a run's fetch.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      reportGlobalRequestError(error, { endpoint: '/api/codex/v1/runs' });
    } finally {
      setUsingItemId(null);
    }
  };

  const handleDrop = async (itemId: string) => {
    await dispatchExplained(`inventory.drop ${itemId} 1`);
  };

  const handleClaim = async () => {
    await dispatchExplained('inventory.claim');
  };

  return (
    <div className="space-y-2" data-testid="inventory-tab">
      <div className="flex flex-wrap justify-between gap-x-3 text-base text-white/60">
        <p data-testid="inventory-capacity">
          {t('me.inventory.capacity', { used: inventory.length, limit: save?.inventorySlotLimit })}
        </p>
        {save && (
          <p data-testid="inventory-gold">
            <span aria-hidden>🪙</span> {t('me.inventory.gold')} <span className="font-medium text-amber-400">{save.player.gold.toLocaleString()}</span>
          </p>
        )}
      </div>
      {!!save?.pendingInventory?.length && (
        <GlassCard className="space-y-3" data-testid="inventory-pending">
          <p className="text-base font-medium">{t('me.inventory.pending')}</p>
          {save.pendingInventory.map((entry, index) => (
            <p key={`${entry.itemId}-${index}`} className="text-base text-white/60">
              {entry.name} {t('me.inventory.quantity', { count: entry.quantity })}
            </p>
          ))}
          <GlassButton disabled={!ready || Boolean(usingItemId)} onClick={handleClaim} data-testid="inventory-claim">
            {t('me.inventory.claim')}
          </GlassButton>
        </GlassCard>
      )}
      {itemResult && <p role="status" className="text-base text-white/75">{itemResult}</p>}
      {items.length === 0 && (
        <GlassCard className="text-center py-8">
          <p className="text-base text-white/50">{t('me.inventory.noItems')}</p>
        </GlassCard>
      )}
      {items.map((entry, index) => (
        <GlassCard key={`${entry.itemId}-${index}`} data-testid={`inventory-item-${entry.itemId}`} size="sm" className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <ItemIcon icon={entry.icon} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className={cn('text-base font-medium truncate', 'text-white')}>
                {entry.name}
              </p>
              <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-base uppercase tracking-[0.18em] text-white/45">
                {t(getTagKey(entry))}
              </span>
              {/* Only one of several equal pieces is worn. */}
              {save?.equippedItems.includes(entry.itemId) && items.findIndex(({ itemId }) => itemId === entry.itemId) === index && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-base text-emerald-300">
                  {t('me.inventory.equipped')}
                </span>
              )}
            </div>
            <p className="text-base text-white/40 truncate">
              {entry.description || t('me.inventory.unknownItem')}
            </p>
          </div>
          <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
            <span className="text-base text-white/60 shrink-0" data-testid={`inventory-quantity-${entry.itemId}`}>
              {t('me.inventory.quantity', { count: entry.quantity })}
            </span>
            <div className="flex flex-wrap justify-end gap-1 shrink-0">
              {entry.kind === 'consumable' && (
                <GlassButton
                  data-testid={`inventory-use-${entry.itemId}`}
                  disabled={!gm.ready || gm.streaming || !!gm.ended || Boolean(usingItemId) || Boolean(save?.battleState) || (!!save?.adventure && save.adventure.phase !== 'active') || (entry.itemId === 'return-scroll' && !save?.adventure)}
                  size="sm" variant="primary" onClick={() => handleUse(entry.itemId)}
                >
                  {t('me.inventory.use')}
                </GlassButton>
              )}
              <GlassButton data-testid={`inventory-drop-${entry.itemId}`} disabled={!ready || Boolean(usingItemId)} size="sm" variant="secondary" onClick={() => handleDrop(entry.itemId)}>
                {t('me.inventory.drop')}
              </GlassButton>
            </div>
          </div>
        </GlassCard>
      ))}
    </div>
  );
}
