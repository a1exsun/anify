import { useState, useMemo, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';

import { GlassCard, GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';
import { ItemIcon } from '@/components/ui/ItemIcon';
import { useEquipment, type EquipmentInfo } from '@/hooks/useEquipment';
import { useSave } from '@/hooks/useSave';
import { useDispatch } from '@/hooks/useDispatch';
import { cn } from '@/lib/utils';
import type { SaveEquipmentSlot } from '@/types/save';

const SLOT_ORDER: SaveEquipmentSlot[] = ['weapon', 'helm', 'armor', 'gloves', 'boots', 'accessory'];

const RARITY_COLORS: Record<string, string> = {
  common: 'border-gray-500/50 bg-gray-500/10',
  uncommon: 'border-emerald-500/50 bg-emerald-500/10',
  rare: 'border-blue-500/50 bg-blue-500/10',
  epic: 'border-purple-500/50 bg-purple-500/10',
  legendary: 'border-white/50 bg-white/10 shadow-[0_0_15px_rgba(255,255,255,0.15)]',
};

const RARITY_TEXT_COLORS: Record<string, string> = {
  common: 'text-gray-400',
  uncommon: 'text-emerald-400',
  rare: 'text-blue-400',
  epic: 'text-purple-400',
  legendary: 'text-white',
};

function EquipmentModal({ children, className, label, onClose }: { children: ReactNode; className: string; label: string; onClose: () => void }) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        aria-label={label}
        aria-modal="true"
        className={cn('w-full max-w-sm p-4 rounded-2xl border backdrop-blur-xl', className)}
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

interface EquipmentDetailModalProps {
  item: EquipmentInfo;
  isEquipped: boolean;
  dispatchReady: boolean;
  onClose: () => void;
  onEquip: () => void;
  onUnequip: () => void;
}

function EquipmentDetailModal({ item, isEquipped, dispatchReady, onClose, onEquip, onUnequip }: EquipmentDetailModalProps) {
  const { t } = useAppI18n();

  return (
    <EquipmentModal className={RARITY_COLORS[item.rarity]!} label={item.name} onClose={onClose}>
      <div className="flex items-start gap-4 mb-4">
        <ItemIcon icon={item.icon} size="lg" className="!w-16 !h-16 !rounded-xl" />
        <div className="flex-1">
          <h3 className={cn('text-lg font-bold', RARITY_TEXT_COLORS[item.rarity])}>
            {item.name}
          </h3>
          <p className="text-white/50 text-base">{t(`me.equipment.slot.${item.type}`)}</p>
        </div>
      </div>

      <p className="text-white/70 text-base mb-4">{item.description}</p>

      {item.stats.length > 0 && (
        <div className="space-y-2 mb-4">
          <h4 className="text-base text-white/50 uppercase">{t('me.equipment.statsBonus')}</h4>
          <div className="grid grid-cols-2 gap-2">
            {item.stats.map((stat, idx) => (
              <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-white/5">
                <span className="text-white/70 text-base">{stat.name}</span>
                <span className="text-green-400 text-base font-medium">{t('me.equipment.statBonusOnly', { value: stat.value })}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2">
        {isEquipped ? (
          <GlassButton className="flex-1" data-testid={`equipment-unequip-${item.id}`} variant="secondary" disabled={!dispatchReady} onClick={onUnequip}>
            {t('me.equipment.unequip')}
          </GlassButton>
        ) : (
          <GlassButton className="flex-1" data-testid={`equipment-equip-${item.id}`} variant="primary" disabled={!dispatchReady} onClick={onEquip}>
            {t('me.equipment.equip')}
          </GlassButton>
        )}
        <GlassButton className="flex-1" variant="secondary" onClick={onClose}>
          {t('me.equipment.close')}
        </GlassButton>
      </div>
    </EquipmentModal>
  );
}

export function EquipmentTab() {
  const { t } = useAppI18n();
  const { equipment, loading } = useEquipment();
  const { save } = useSave();
  const equippedItemIds = save?.equippedItems ?? [];
  const { dispatchExplained, ready: dispatchReady } = useDispatch();
  const [selectedItem, setSelectedItem] = useState<EquipmentInfo | null>(null);
  const [emptySlot, setEmptySlot] = useState<SaveEquipmentSlot | null>(null);

  const equippedItems = useMemo(() => {
    return equippedItemIds
      .map((id) => equipment.find((entry) => entry.id === id))
      .filter((entry): entry is EquipmentInfo => !!entry);
  }, [equippedItemIds, equipment]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40 text-white/50" data-testid="equipment-tab">
        {t('me.equipment.loading')}
      </div>
    );
  }

  const totalStats = equippedItems.reduce(
    (acc, item) => {
      item.stats.forEach((stat) => {
        acc[stat.name] = (acc[stat.name] || 0) + stat.value;
      });
      return acc;
    },
    {} as Record<string, number>
  );

  const handleEquip = async (equipmentId: string) => {
    await dispatchExplained(`character.equip ${equipmentId}`);
    setSelectedItem(null);
    setEmptySlot(null);
  };

  const handleUnequip = async (equipmentId: string) => {
    await dispatchExplained(`character.unequip ${equipmentId}`);
    setSelectedItem(null);
  };

  const isEquipped = (id: string) => equippedItemIds.includes(id);
  const availableEquipment = equipment.filter((entry) => !isEquipped(entry.id));

  const fitting = availableEquipment.filter((entry) => entry.type === emptySlot);

  const renderAvailable = (item: EquipmentInfo) => (
    <div
      key={item.id}
      className={cn(
        'flex flex-col gap-3 rounded-xl border p-3 backdrop-blur-xl sm:flex-row sm:items-center',
        RARITY_COLORS[item.rarity]
      )}
      data-testid={`equipment-card-${item.id}`}
    >
      <ItemIcon icon={item.icon} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className={cn('truncate text-base font-medium', RARITY_TEXT_COLORS[item.rarity])}>
            {item.name}
          </p>
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-base uppercase tracking-[0.18em] text-white/45">
            {t(`me.equipment.slot.${item.type}`)}
          </span>
        </div>
        <p className="truncate text-base text-white/45">{item.description}</p>
      </div>
      <GlassButton className="w-full sm:w-auto" data-testid={`equipment-equip-${item.id}`} size="sm" variant="primary" disabled={!dispatchReady} onClick={() => handleEquip(item.id)}>
        {t('me.equipment.equip')}
      </GlassButton>
    </div>
  );

  return (
    <div className="space-y-4" data-testid="equipment-tab">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SLOT_ORDER.map((slot, index) => {
          const item = equippedItems.find((e) => e.type === slot);
          return (
            <motion.div
              key={slot}
              data-testid={`equipment-slot-${slot}`}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.05 }}
            >
              <button
                className={cn(
                  'block w-full text-left p-3 rounded-xl border transition-all cursor-pointer backdrop-blur-xl',
                  item
                    ? `${RARITY_COLORS[item.rarity]} hover:scale-[1.02]`
                    : 'border-white/10 border-dashed bg-white/5 hover:bg-white/10'
                )}
                data-testid={item ? `equipment-card-${item.id}` : undefined}
                data-ui-feedback="glass"
                onClick={() => (item ? setSelectedItem(item) : setEmptySlot(slot))}
                type="button"
              >
                <div className="text-base text-white/50 mb-2">{t(`me.equipment.slot.${slot}`)}</div>
                <div className="flex items-center gap-3">
                  {item ? (
                    <ItemIcon icon={item.icon} />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-2xl text-white/30">
                      +
                    </div>
                  )}
                  {item && (
                    <div className="flex-1 min-w-0">
                      <h3 className={cn('text-base font-medium truncate', RARITY_TEXT_COLORS[item.rarity])}>
                        {item.name}
                      </h3>
                      <div className="flex gap-2 mt-1">
                        {item.stats.slice(0, 2).map((stat, idx) => (
                          <span key={idx} className="text-base text-white/50">
                            {t('me.equipment.statPair', { name: stat.name, value: stat.value })}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </button>
            </motion.div>
          );
        })}
      </div>

      {Object.keys(totalStats).length > 0 && (
        <GlassCard variant="default" size="sm">
          <h3 className="text-base font-medium text-white/80 mb-3">{t('me.equipment.totalStats')}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(totalStats).map(([stat, value]) => (
              <div key={stat} className="text-center p-2 rounded-lg bg-white/5">
                <div className="text-lg font-bold text-green-400">{t('me.equipment.statBonusOnly', { value })}</div>
                <div className="text-base text-white/50">{t('me.equipment.statKeyUnknown', { stat })}</div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {availableEquipment.length > 0 && (
        <GlassCard variant="default" size="sm">
          <h3 className="mb-3 text-base font-medium text-white/80">{t('me.equipment.availableHeading')}</h3>
          <div className="space-y-2">
            {availableEquipment.map(renderAvailable)}
          </div>
        </GlassCard>
      )}

      <AnimatePresence>
        {selectedItem && (
          <EquipmentDetailModal
            item={selectedItem}
            isEquipped={isEquipped(selectedItem.id)}
            dispatchReady={dispatchReady}
            onClose={() => setSelectedItem(null)}
            onEquip={() => handleEquip(selectedItem.id)}
            onUnequip={() => handleUnequip(selectedItem.id)}
          />
        )}
        {emptySlot && (
          <EquipmentModal className="max-h-[80dvh] space-y-3 overflow-y-auto border-white/20 bg-black/40" label={t(`me.equipment.slot.${emptySlot}`)} onClose={() => setEmptySlot(null)}>
            <h3 className="text-lg font-bold text-white">{t(`me.equipment.slot.${emptySlot}`)}</h3>
            {fitting.length > 0 ? fitting.map(renderAvailable) : <p className="text-base text-white/70">{t('me.equipment.noneForSlot')}</p>}
            <GlassButton className="w-full" variant="secondary" onClick={() => setEmptySlot(null)}>
              {t('me.equipment.close')}
            </GlassButton>
          </EquipmentModal>
        )}
      </AnimatePresence>
    </div>
  );
}
