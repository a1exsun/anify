import { useState } from 'react';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import type { InventorySubTabId } from '@/components/me/MeTabs';
import { InventoryTab } from '@/components/me/InventoryTab';

export function InventoryPanel() {
    const { t } = useAppI18n();
    const subTabs: { id: InventorySubTabId; label: string; icon: string }[] = [
        { id: 'equipment', label: t('panel.inventory.tabs.equipment'), icon: '⚔️' },
        { id: 'consumable', label: t('panel.inventory.tabs.consumable'), icon: '🧪' },
        { id: 'material', label: t('panel.inventory.tabs.material'), icon: '⛏️' },
        { id: 'other', label: t('panel.inventory.tabs.other'), icon: '📦' },
    ];
    const [activeTab, setActiveTab] = useState<InventorySubTabId>('equipment');

    return (
        <div className="flex min-h-0 w-full flex-col gap-4 max-h-[65vh] h-full">
            {/* Sub-tab pills：固定高度与宽度，避免内容切换时整条被挤压变窄 */}
            <div className="flex shrink-0 w-full gap-1 overflow-x-auto pb-1 scrollbar-hide">
                {subTabs.map((tab) => (
                    <button
                        key={tab.id}
                        className={cn(
                            'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-base font-medium whitespace-nowrap transition-all',
                            activeTab === tab.id
                                ? 'bg-white/20 text-white border border-white/30'
                                : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10 hover:text-white/80'
                        )}
                        data-testid={`inventory-panel-subtab-${tab.id}`}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <span>{tab.icon}</span>
                        <span>{tab.label}</span>
                    </button>
                ))}
            </div>

            {/* Content：min-h-0 便于 flex 收缩，仅此处滚动；scrollbar-gutter 避免滚动条出现时整条变窄 */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent [scrollbar-gutter:stable]">
                <InventoryTab subTab={activeTab} />
            </div>
        </div>
    );
}
