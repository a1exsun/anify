import { cn } from '@/lib/utils';
import { useAppI18n } from '@/i18n/useAppI18n';

export type MeCategoryId = 'character' | 'inventory';
export type CharacterSubTabId = 'stats' | 'equipment' | 'grimoire';
export type InventorySubTabId = 'equipment' | 'consumable' | 'material' | 'other';

interface CategoryDef {
  id: MeCategoryId;
  labelKey: string;
  icon: string;
}

interface SubTabDef {
  id: string;
  labelKey: string;
  icon: string;
}

const CATEGORIES: CategoryDef[] = [
  { id: 'character', labelKey: 'me.tabs.categoryCharacter', icon: '👤' },
  { id: 'inventory', labelKey: 'me.tabs.categoryInventory', icon: '🎒' },
];

const CHARACTER_SUB_TABS: SubTabDef[] = [
  { id: 'stats', labelKey: 'me.tabs.stats', icon: '📊' },
  { id: 'equipment', labelKey: 'me.tabs.equipment', icon: '⚔️' },
  { id: 'grimoire', labelKey: 'me.tabs.grimoire', icon: '📖' },
];

const INVENTORY_SUB_TABS: SubTabDef[] = [
  { id: 'equipment', labelKey: 'me.tabs.equipment', icon: '⚔️' },
  { id: 'consumable', labelKey: 'me.tabs.consumable', icon: '🧪' },
  { id: 'material', labelKey: 'me.tabs.material', icon: '⛏️' },
  { id: 'other', labelKey: 'me.tabs.other', icon: '📦' },
];

const SUB_TABS: Record<MeCategoryId, SubTabDef[]> = {
  character: CHARACTER_SUB_TABS,
  inventory: INVENTORY_SUB_TABS,
};

interface MeTabsProps {
  activeCategory: MeCategoryId;
  activeSubTab: string;
  onCategoryChange: (cat: MeCategoryId) => void;
  onSubTabChange: (tab: string) => void;
}

export function MeTabs({ activeCategory, activeSubTab, onCategoryChange, onSubTabChange }: MeTabsProps) {
  const { t } = useAppI18n();
  const subTabs = SUB_TABS[activeCategory];

  return (
    <div className="space-y-3">
      {/* Level 1: Segmented Control */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/5 border border-white/10 backdrop-blur-xl">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            className={cn(
              'flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-base font-medium transition-all',
              activeCategory === cat.id
                ? 'bg-white/20 text-white shadow-[0_0_15px_rgba(255,255,255,0.1)]'
                : 'text-white/60 hover:text-white/80 hover:bg-white/5'
            )}
            data-testid={`me-category-${cat.id}`}
            onClick={() => onCategoryChange(cat.id)}
          >
            <span>{cat.icon}</span>
            <span>{t(cat.labelKey)}</span>
          </button>
        ))}
      </div>

      {/* Level 2: Sub-tab pills */}
      <div className="flex gap-1 overflow-x-auto pb-2 scrollbar-hide">
        {subTabs.map((tab) => (
          <button
            key={tab.id}
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 rounded-xl text-base font-medium whitespace-nowrap transition-all backdrop-blur-xl',
              activeSubTab === tab.id
                ? 'bg-white/20 text-white border border-white/30 shadow-[0_0_15px_rgba(255,255,255,0.1)]'
                : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10 hover:text-white/80'
            )}
            data-testid={`me-subtab-${activeCategory}-${tab.id}`}
            onClick={() => onSubTabChange(tab.id)}
          >
            <span>{tab.icon}</span>
            <span>{t(tab.labelKey)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
