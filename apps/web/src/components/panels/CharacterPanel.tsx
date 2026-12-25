import { useState } from 'react';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import type { CharacterSubTabId } from '@/components/me/MeTabs';
import { CharacterTab } from '@/components/me/CharacterTab';
import { EquipmentTab } from '@/components/me/EquipmentTab';
import { GrimoireTab } from '@/components/me/GrimoireTab';

export function CharacterPanel() {
    const { t } = useAppI18n();
    const subTabs: { id: CharacterSubTabId; label: string; icon: string }[] = [
        { id: 'stats', label: t('panel.character.tabs.stats'), icon: '📊' },
        { id: 'equipment', label: t('panel.character.tabs.equipment'), icon: '⚔️' },
        { id: 'grimoire', label: t('panel.character.tabs.grimoire'), icon: '📖' },
    ];
    const [activeTab, setActiveTab] = useState<CharacterSubTabId>('equipment');

    const renderContent = () => {
        switch (activeTab) {
            case 'stats':
                return <CharacterTab />;
            case 'equipment':
                return <EquipmentTab />;
            case 'grimoire':
                return <GrimoireTab />;
        }
    };

    return (
        <div className="flex h-full min-h-0 flex-col gap-4" data-testid="character-panel">
            {/* Sub-tab pills：固定不收缩，避免切到法术时整条变窄 */}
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
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <span>{tab.icon}</span>
                        <span>{tab.label}</span>
                    </button>
                ))}
            </div>

            {/* Content：min-h-0 便于 flex 收缩，仅此处滚动；overscroll-contain 避免移动端滚动穿透 */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
                {renderContent()}
            </div>
        </div>
    );
}
