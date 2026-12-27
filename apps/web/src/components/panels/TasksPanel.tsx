import { useState, useMemo } from 'react';
import { GlassButton, GlassCard } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import { useSave } from '@/hooks/useSave';
import { useDispatch } from '@/hooks/useDispatch';
import { useWorld } from '@/contexts/WorldContext';

type QuestOfferAction = 'accept' | 'reject' | 'shelve';

export function TasksPanel() {
    const { t } = useAppI18n();
    const { save } = useSave();
    const { currentWorld } = useWorld();
    const dynamicQuests = save?.dynamicQuests ?? null;
    const pendingQuestOffers = save?.pendingQuestOffers ?? [];
    const { dispatch, ready } = useDispatch();
    const [pendingQuestOfferAction, setPendingQuestOfferAction] = useState<string | null>(null);
    const [questActionError, setQuestActionError] = useState<string | null>(null);

    const activeQuests = useMemo(() => [
        ...(currentWorld?.quests ?? [])
            .filter((quest) => save?.quests.activeQuests.includes(quest.id))
            .map((quest) => ({ ...quest, key: `static:${quest.id}` })),
        ...(dynamicQuests?.quests ?? [])
            .filter((quest) => dynamicQuests?.activeQuestIds.includes(quest.id))
            .map((quest) => ({ ...quest, key: `dynamic:${quest.id}` })),
    ], [currentWorld, save?.quests, dynamicQuests]);

    const completedQuests = useMemo(() => [
        ...(currentWorld?.quests ?? [])
            .filter((quest) => save?.quests.completedQuests.includes(quest.id))
            .map((quest) => ({ ...quest, key: `static:${quest.id}` })),
        ...(dynamicQuests?.quests ?? [])
            .filter((quest) => dynamicQuests?.completedQuestIds.includes(quest.id))
            .map((quest) => ({ ...quest, key: `dynamic:${quest.id}` })),
    ], [currentWorld, save?.quests, dynamicQuests]);

    const rewardText = ({ amount, id, type }: { amount: number; id?: string; type: string }) => {
        const text = `${amount} ${t(type === 'skill' ? 'battle.action.skill' : `quest.reward.${type}`)}`;
        if (!id || type === 'exp' || type === 'gold') return text;
        const things = [...(currentWorld?.items ?? []), ...(currentWorld?.equipment ?? []), ...(currentWorld?.grimoire ?? [])];
        return `${text} (${things.find((thing) => thing.id === id)?.name ?? id})`;
    };

    const handleQuestOffer = async (questId: string, action: QuestOfferAction) => {
        const actionKey = `${questId}:${action}`;
        setPendingQuestOfferAction(actionKey);
        setQuestActionError(null);
        try {
            const result = await dispatch(`quest.offer-${action} ${questId}`);
            if (!result.success) setQuestActionError(result.message);
        } finally {
            setPendingQuestOfferAction(null);
        }
    };

    return (
        <div className="flex h-full min-h-0 flex-col gap-4" data-testid="tasks-panel">
            <div className="shrink-0 text-base font-medium uppercase tracking-[0.18em] text-amber-300/80">
                {t('panel.tasks.heading', { count: activeQuests.length + pendingQuestOffers.length })}
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
                    {questActionError && (
                        <GlassCard className="border-red-400/30 bg-red-950/35 py-3">
                            <p className="text-base text-red-100">{questActionError}</p>
                        </GlassCard>
                    )}
                    {pendingQuestOffers.length > 0 && (
                        <div className="text-base font-medium uppercase tracking-[0.18em] text-amber-300/80">
                            {t('panel.tasks.pendingOffers', { count: pendingQuestOffers.length })}
                        </div>
                    )}
                    {pendingQuestOffers.map((offer) => (
                        <GlassCard key={offer.id} size="sm" variant="glow" className="border-amber-300/25">
                            <div className="space-y-3">
                                <div>
                                    <div className="mb-1 flex flex-wrap items-center gap-2">
                                        <span className={cn(
                                            'rounded px-1.5 py-0.5 text-base font-medium',
                                            offer.category === 'main'
                                                ? 'bg-amber-500/20 text-amber-400'
                                                : 'bg-blue-500/20 text-blue-400'
                                        )}>
                                            {offer.category === 'main' ? t('panel.tasks.category.main') : t('panel.tasks.category.side')}
                                        </span>
                                        <h3 className="text-base font-bold text-white">{offer.name}</h3>
                                        {save?.flags[`quest-offer-shelved:${offer.id}`] === true && (
                                            <span className="text-base text-white/50">{t('panel.tasks.shelved')}</span>
                                        )}
                                    </div>
                                    <p className="text-base text-white/55">{offer.description}</p>
                                </div>
                                {(offer.objectives?.length ?? 0) > 0 && (
                                    <div className="space-y-1">
                                        {offer.objectives?.map((objective, index) => (
                                            <div key={typeof objective === 'string' ? `${offer.id}:${index}` : objective.id} className="flex items-center gap-1.5 text-base text-white/60">
                                                <span className="text-white/30">○</span>
                                                <span>{typeof objective === 'string' ? objective : objective.description}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {(offer.rewards?.length ?? 0) > 0 && (
                                    <div className="flex flex-wrap items-center gap-2 text-base">
                                        <span className="text-white/40">{t('panel.tasks.rewardLabel')}</span>
                                        {offer.rewards?.map((reward, index) => (
                                            <span key={`${reward.type}:${reward.id ?? index}`} className="font-medium text-amber-400">
                                                {rewardText(reward)}
                                            </span>
                                        ))}
                                    </div>
                                )}
                                <div className="flex flex-wrap gap-2">
                                    <GlassButton
                                        disabled={!ready || pendingQuestOfferAction !== null}
                                        onClick={() => void handleQuestOffer(offer.id, 'accept')}
                                        size="sm"
                                        variant="primary"
                                    >
                                        {t('interaction.accept')}
                                    </GlassButton>
                                    <GlassButton
                                        disabled={!ready || pendingQuestOfferAction !== null}
                                        onClick={() => void handleQuestOffer(offer.id, 'reject')}
                                        size="sm"
                                        variant="danger"
                                    >
                                        {t('interaction.reject')}
                                    </GlassButton>
                                    <GlassButton
                                        disabled={!ready || pendingQuestOfferAction !== null}
                                        onClick={() => void handleQuestOffer(offer.id, 'shelve')}
                                        size="sm"
                                        variant="ghost"
                                    >
                                        {t('interaction.shelve')}
                                    </GlassButton>
                                </div>
                            </div>
                        </GlassCard>
                    ))}
                    {activeQuests.length === 0 && completedQuests.length === 0 && pendingQuestOffers.length === 0 && (
                        <GlassCard className="text-center py-8">
                            <p className="text-base text-white/50">{t('panel.tasks.emptyQuests')}</p>
                        </GlassCard>
                    )}
                    {activeQuests.map((quest) => (
                        <GlassCard key={quest.key} size="sm" variant="glow">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div className="flex-1">
                                    <div className="mb-1 flex flex-wrap items-center gap-2">
                                        <span className={cn(
                                            'px-1.5 py-0.5 rounded text-base font-medium',
                                            quest.category === 'main'
                                                ? 'bg-amber-500/20 text-amber-400'
                                                : 'bg-blue-500/20 text-blue-400'
                                        )}>
                                            {t(`quest.list.category.${quest.category}`)}
                                        </span>
                                        <h3 className="font-bold text-white text-base">{quest.name}</h3>
                                    </div>
                                    <p className="text-base text-white/50 mb-2">{quest.description}</p>
                                    {quest.objectives.length > 0 && (
                                        <div className="space-y-1 mb-2">
                                            {quest.objectives.map((obj) => (
                                                <div key={obj.id} className="flex items-center gap-1.5 text-base text-white/60">
                                                    <span className="text-white/30">○</span>
                                                    <span>{obj.description}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {quest.rewards.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-2 text-base">
                                            <span className="text-white/40">{t('panel.tasks.rewardLabel')}</span>
                                            {quest.rewards.map((r, i) => (
                                                <span key={i} className="text-amber-400 font-medium">
                                                    {rewardText(r)}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <span className="text-base text-white/50">
                                    {t('panel.tasks.inProgress')}
                                </span>
                            </div>
                        </GlassCard>
                    ))}
                    {completedQuests.length > 0 && (
                        <>
                            <div className="text-base text-white/40 mt-2">{t('panel.tasks.completed', { count: completedQuests.length })}</div>
                            {completedQuests.map((quest) => (
                                <GlassCard key={quest.key} size="sm" variant="dark" className="opacity-60">
                                    <div className="flex items-center gap-2">
                                        <span className="text-green-400 text-base">✓</span>
                                        <span className="text-white/60 text-base">{quest.name}</span>
                                        <span className="text-white/30 text-base ml-auto">{t(`quest.list.category.${quest.category}`)}</span>
                                    </div>
                                </GlassCard>
                            ))}
                        </>
                    )}
            </div>
        </div>
    );
}
