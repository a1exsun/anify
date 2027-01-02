import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";

import {
  MeTabs,
  type MeCategoryId,
  type CharacterSubTabId,
  type InventorySubTabId,
  CharacterTab,
  EquipmentTab,
  GrimoireTab,
  InventoryTab,
  PlayerCard,
} from "@/components/me";
import { GlassContainer } from "@/components/ui/glass-card";

const VALID_CATEGORIES: MeCategoryId[] = ['character', 'inventory'];
const CHARACTER_TABS: CharacterSubTabId[] = ['stats', 'equipment', 'grimoire'];
const INVENTORY_TABS: InventorySubTabId[] = ['equipment', 'consumable', 'material', 'other'];

const DEFAULT_SUB_TAB: Record<MeCategoryId, string> = {
  character: 'equipment',
  inventory: 'equipment',
};

interface MeSearchParams {
  cat?: MeCategoryId;
  tab?: string;
}

export const Route = createFileRoute("/me")({
  component: MePage,
  validateSearch: (search: Record<string, unknown>): MeSearchParams => {
    const cat = search.cat as string | undefined;
    const tab = search.tab as string | undefined;

    const validCat = cat && VALID_CATEGORIES.includes(cat as MeCategoryId)
      ? (cat as MeCategoryId)
      : undefined;

    const validTabs = validCat === 'inventory' ? INVENTORY_TABS : CHARACTER_TABS;
    const validTab = tab && validTabs.includes(tab as never)
      ? tab
      : undefined;

    return { cat: validCat, tab: validTab };
  },
});

function MePage() {
  const navigate = useNavigate();
  const { cat, tab } = useSearch({ from: "/me" });

  const activeCategory: MeCategoryId = cat || 'character';
  const activeSubTab = tab || DEFAULT_SUB_TAB[activeCategory];

  const handleCategoryChange = useCallback(
    (newCat: MeCategoryId) => {
      navigate({
        to: "/me",
        search: { cat: newCat, tab: DEFAULT_SUB_TAB[newCat] },
        replace: true,
      });
    },
    [navigate]
  );

  const handleSubTabChange = useCallback(
    (newTab: string) => {
      navigate({
        to: "/me",
        search: { cat: activeCategory, tab: newTab },
        replace: true,
      });
    },
    [navigate, activeCategory]
  );

  const renderTabContent = () => {
    if (activeCategory === 'inventory') {
      return <InventoryTab subTab={activeSubTab as InventorySubTabId} />;
    }

    switch (activeSubTab) {
      case 'stats':
        return <CharacterTab />;
      case 'equipment':
        return <EquipmentTab />;
      case 'grimoire':
        return <GrimoireTab />;
      default:
        return <EquipmentTab />;
    }
  };

  return (
    <GlassContainer>
      <div className="mb-6"><PlayerCard /></div>

      {/* Tabs */}
      <div className="mb-4">
        <MeTabs
          activeCategory={activeCategory}
          activeSubTab={activeSubTab}
          onCategoryChange={handleCategoryChange}
          onSubTabChange={handleSubTabChange}
        />
      </div>

      {/* Tab Content */}
      <div>{renderTabContent()}</div>
    </GlassContainer>
  );
}
