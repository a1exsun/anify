import { useEffect, useMemo, useRef, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  GlassCard,
  GlassContainer,
  GlassButton,
} from '../../components/ui/glass-card';
import {
  SettingsGroup,
  SettingsToggle,
  SettingsSlider,
  SettingsSelect,
} from '../../components/settings';
import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import {
  getCurrentAccountSession,
  getAccountErrorCode,
  loadUsageOverview,
  logoutAccount,
  observeAccountSession,
  type TokenEventResponse,
  type TokenSummaryResponse,
} from '@/lib/account';
import { saveAccountProfile } from '@/lib/account/profile';
import { loadPlayerStateSnapshot } from '@/lib/player-state';
import { useAuth } from '../../contexts/AuthContext';
import { useGameData } from '../../contexts/GameDataContext';
import { useSettingsStore, type Language } from '../../stores/settingsStore';
import { formatDate, formatDateTime, formatNumber } from '@/i18n/format';
import { normalizeAppLanguage } from '@/i18n/types';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { createIdempotencyKey } from '@/lib/idempotency';
import { resetWorldClientState } from '@/lib/resetWorldClientState';
import { clearIntroCompleted, markResetWorldOnboardingPending } from '@/lib/resetWorldFlow';
import { mutateSave } from '@/hooks/useSave';
import { deleteCodexUserData } from '@/lib/codex-shell/client';
import { setRemoteSaveRecord } from '@/lib/remote-save-v2';
import { AvatarCropModal } from '@/components/ui/AvatarCropModal';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';

export const Route = createFileRoute('/_user/settings')({
  component: SettingsPage,
});

type SettingSectionId =
  | 'account'
  | 'display'
  | 'audio'
  | 'notifications'
  | 'developer'
  | 'about';

type SettingsModalState =
  | { type: 'language-reset'; nextLanguage: Language; nextLanguageLabel: string }
  | { type: 'r18-reset'; nextNsfwEnabled: boolean }
  | { type: 'world-reset' }
  | { type: 'reset-all' }
  | { type: 'error'; message: string };

function SettingsPage() {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const { clearMessages } = useGameData();
  const [activeSection, setActiveSection] = useState<SettingSectionId>('account');
  const [accountUser, setAccountUser] = useState(() => getCurrentAccountSession());
  const [playerState, setPlayerState] = useState<{
    isInitialized: boolean;
    characterName: string;
  } | null>(null);
  const [isLoadingState, setIsLoadingState] = useState(false);
  const [isResettingWorld, setIsResettingWorld] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [pendingCropUrl, setPendingCropUrl] = useState<string | null>(null);
  const pendingBlobRef = useRef<Blob | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [usageSummary, setUsageSummary] = useState<TokenSummaryResponse | null>(null);
  const [usageEvents, setUsageEvents] = useState<TokenEventResponse[]>([]);
  const [isLoadingUsage, setIsLoadingUsage] = useState(true);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [canSetVolume, setCanSetVolume] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [modalState, setModalState] = useState<SettingsModalState | null>(null);
  const usageUserId = accountUser?.uid ?? null;

  const {
    display,
    audio,
    notifications,
    game,
    debugMode,
    updateDisplay,
    updateAudio,
    updateNotifications,
    updateGame,
    setDebugMode,
    resetSettings,
  } = useSettingsStore();

  const avatarDisplayUrl = customAvatarUrl ?? accountUser?.photoURL;

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setPendingCropUrl(URL.createObjectURL(file));
  };

  const handleSaveProfile = async () => {
    const nextName = accountName.trim();

    if (!accountUser) {
      setAccountError(t('settings.account.notAuthenticated'));
      return;
    }

    if (!nextName) {
      setAccountError(t('settings.account.nameRequired'));
      return;
    }

    setIsSavingAccount(true);
    setAccountError(null);
    setAccountSuccess(null);

    const avatarBlob = pendingBlobRef.current;
    const prevPhotoUrl = accountUser.photoURL ?? null;

    try {
      if (avatarBlob) {
        setIsUploadingAvatar(true);
      }

      const savedProfile = await saveAccountProfile({
        customAvatarBlob: avatarBlob,
        displayName: nextName,
      });

      setAccountName(savedProfile.displayName);
      setCustomAvatarUrl(savedProfile.photoURL);
      pendingBlobRef.current = null;
      refreshUser();
      setAccountUser(getCurrentAccountSession());
      setAccountSuccess(t('settings.account.saveSuccess'));
    } catch (error) {
      console.error('Failed to update account profile:', error);
      const code = getAccountErrorCode(error);
      setAccountError(code === 'name-required'
        ? t('settings.account.nameRequired')
        : avatarBlob
          ? t('settings.account.avatarUploadFailed')
          : t('settings.account.saveFailed'));
      pendingBlobRef.current = null;
      setCustomAvatarUrl(prevPhotoUrl);
    } finally {
      setIsUploadingAvatar(false);
      setIsSavingAccount(false);
    }
  };

  const handleCropConfirm = (blob: Blob) => {
    if (pendingCropUrl) { URL.revokeObjectURL(pendingCropUrl); }
    setPendingCropUrl(null);
    pendingBlobRef.current = blob;
    const previewUrl = URL.createObjectURL(blob);
    setCustomAvatarUrl(previewUrl);
  };

  const handleCropCancel = () => {
    if (pendingCropUrl) { URL.revokeObjectURL(pendingCropUrl); }
    setPendingCropUrl(null);
  };

  // An iPhone takes the volume, puts it back a moment later and sends no event, so reading it at once proves nothing.
  useEffect(() => {
    const probe = new Audio();
    probe.onvolumechange = () => setCanSetVolume(probe.volume === 0.5);
    probe.volume = 0.5;
  }, []);

  useEffect(() => {
    if (isEditingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [isEditingName]);

  const formatUsd = (value: number) =>
    `$${formatNumber(value, {
      maximumFractionDigits: value >= 1 ? 2 : 6,
      minimumFractionDigits: value >= 1 ? 2 : 4,
    })}`;

  const handleResetWorld = async ({
    nextLanguage,
    nextNsfwEnabled = game.nsfwEnabled,
    resetAll = false,
  }: { nextLanguage: Language; nextNsfwEnabled?: boolean; resetAll?: boolean }) => {
    if (!accountUser) {
      setModalState({ type: 'error', message: t('settings.account.notAuthenticated') });
      return;
    }
    setIsResettingWorld(true);
    try {
      await deleteCodexUserData();
      await api.request('/v1/player/save', {
        method: 'DELETE',
        idempotencyKey: createIdempotencyKey('save-delete'),
      });
      setRemoteSaveRecord(null);
      await mutateSave(null, false);
      if (resetAll) resetSettings();
      updateDisplay({ language: nextLanguage });
      updateGame({ nsfwEnabled: nextNsfwEnabled });
      resetWorldClientState({ clearMessages });
      markResetWorldOnboardingPending();
      clearIntroCompleted(accountUser.uid);
      window.location.assign('/landing');
    } catch (error) {
      console.error('[Settings] Failed to reset world:', error);
      setModalState({
        type: 'error',
        message: error instanceof Error ? error.message : t('settings.developer.resetWorldFailed'),
      });
    } finally {
      setIsResettingWorld(false);
    }
  };

  useEffect(() => {
    return observeAccountSession((currentUser) => {
      setAccountUser(currentUser);
    });
  }, []);

  useEffect(() => {
    if (!accountUser) {
      setAccountName('');
      setCustomAvatarUrl(null);
      setAccountError(null);
      return;
    }
    setAccountName(accountUser.displayName ?? '');
    setCustomAvatarUrl(accountUser.photoURL);
    setAccountError(null);
  }, [accountUser]);

  useEffect(() => {
    let isMounted = true;

    const loadUsage = async () => {
      if (!usageUserId) {
        if (isMounted) {
          setUsageSummary(null);
          setUsageEvents([]);
          setUsageError(null);
          setIsLoadingUsage(false);
        }
        return;
      }

      setIsLoadingUsage(true);
      setUsageError(null);

      try {
        const overview = await loadUsageOverview(5);

        if (!isMounted) {
          return;
        }

        setUsageSummary(overview.summary);
        setUsageEvents(overview.recentDebitEvents);
      } catch (error) {
        console.error('Failed to load usage summary:', error);
        if (isMounted) {
          setUsageSummary(null);
          setUsageEvents([]);
          setUsageError(
            error instanceof Error ? error.message : t('settings.account.usageLoadFailed')
          );
        }
      } finally {
        if (isMounted) {
          setIsLoadingUsage(false);
        }
      }
    };

    void loadUsage();

    return () => {
      isMounted = false;
    };
  }, [t, usageUserId]);

  const usageCards = useMemo(() => {
    if (!usageSummary) {
      return [];
    }

    return [
      {
        label: t('settings.account.usageLifetimeTokens'),
        value: formatNumber(usageSummary.lifetimeUsedTokens),
        foot: t('tokenUsage.cards.tokenUnit'),
      },
      {
        label: t('settings.account.usageLifetimeCost'),
        value: formatUsd(usageSummary.lifetimeUsedUsd),
        foot: t('settings.account.usageUsdFoot'),
      },
      {
        label: t('settings.account.usageRemainingBudget'),
        value:
          usageSummary.remainingUsd === null
            ? t('settings.account.usageUnmetered')
            : formatUsd(usageSummary.remainingUsd),
        foot:
          usageSummary.remainingUsd === null
            ? t('settings.account.usageNoBudgetCap')
            : t('settings.account.usageBudgetFoot'),
      },
    ];
  }, [t, usageSummary]);

  const usageCycleLabel = useMemo(() => {
    const activePeriod = usageSummary?.entitlement.activePeriod;

    if (!activePeriod) {
      return null;
    }

    return t('tokenUsage.usageCycle', {
      start: formatDate(activePeriod.periodStart),
      end: formatDate(activePeriod.periodEnd),
    });
  }, [t, usageSummary]);


  const sections: Array<{ id: SettingSectionId; title: string; icon: string }> = [
    { id: 'account', title: t('settings.sections.account'), icon: '👤' },
    { id: 'display', title: t('settings.sections.display'), icon: '🖥️' },
    { id: 'audio', title: t('settings.sections.audio'), icon: '🔊' },
    { id: 'notifications', title: t('settings.sections.notifications'), icon: '🔔' },
    { id: 'developer', title: t('settings.sections.developer'), icon: '🛠️' },
    { id: 'about', title: t('settings.sections.about'), icon: 'ℹ️' },
  ];

  const languageOptions = [
    { value: 'en', label: t('settings.options.language.en') },
    { value: 'zh', label: t('settings.options.language.zh') },
  ];

  const handleLanguageChange = (value: string) => {
    const nextLanguage = value as Language;

    if (isResettingWorld || nextLanguage === display.language) {
      return;
    }

    const nextLanguageLabel =
      languageOptions.find((option) => option.value === nextLanguage)?.label ?? nextLanguage;
    setModalState({ type: 'language-reset', nextLanguage, nextLanguageLabel });
  };

  const handleModalConfirm = () => {
    if (!modalState || isResettingWorld) {
      return;
    }

    if (modalState.type === 'language-reset') {
      const { nextLanguage } = modalState;
      setModalState(null);
      void handleResetWorld({ nextLanguage });
      return;
    }

    if (modalState.type === 'world-reset') {
      void handleResetWorld({ nextLanguage: display.language });
      return;
    }

    if (modalState.type === 'r18-reset') {
      void handleResetWorld({
        nextLanguage: display.language,
        nextNsfwEnabled: modalState.nextNsfwEnabled,
      });
      return;
    }

    if (modalState.type === 'reset-all') {
      if (game.nsfwEnabled) {
        void handleResetWorld({ nextLanguage: normalizeAppLanguage(navigator.language), nextNsfwEnabled: false, resetAll: true });
        return;
      }
      resetSettings();
      setModalState(null);
    }
  };

  const handleModalClose = () => {
    if (isResettingWorld) {
      return;
    }

    setModalState(null);
  };

  const modalTitle =
    modalState?.type === 'language-reset'
      ? t('settings.display.languageResetTitle')
      : modalState?.type === 'r18-reset'
        ? t('settings.developer.r18ResetTitle')
        : modalState?.type === 'world-reset'
          ? t('settings.developer.resetWorldAction')
          : modalState?.type === 'reset-all'
            ? t('settings.about.resetAllTitle')
            : modalState?.type === 'error'
              ? t('common.error')
              : '';

  const modalMessage =
    modalState?.type === 'language-reset'
      ? t('settings.display.languageResetConfirm', { language: modalState.nextLanguageLabel, deletes: t('settings.developer.resetWorldConfirm') })
      : modalState?.type === 'r18-reset'
        ? t(modalState.nextNsfwEnabled
          ? 'settings.developer.r18EnableConfirm'
          : 'settings.developer.r18DisableConfirm')
        : modalState?.type === 'world-reset'
          ? t('settings.developer.resetWorldConfirm')
          : modalState?.type === 'reset-all'
            ? [
              t('settings.about.resetAllConfirm'),
              game.nsfwEnabled ? t('settings.developer.r18DisableConfirm') : '',
            ].filter(Boolean).join(' ')
            : modalState?.type === 'error'
              ? modalState.message
              : '';

  const themeOptions = [
    { value: 'dark', label: t('settings.options.theme.dark') },
    { value: 'light', label: t('settings.options.theme.light') },
    { value: 'auto', label: t('settings.options.theme.auto') },
  ];

  const renderContent = () => {
    switch (activeSection) {
      case 'account':
        return (
          <div className="space-y-6">
            <SettingsGroup title={t('settings.account.profileTitle')} icon="👤">
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 md:flex-row md:items-center">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-3xl border border-white/20 bg-black/20 transition hover:border-white/40"
                  >
                    <PlayerAvatar
                      src={avatarDisplayUrl}
                      alt={t('settings.account.avatarLabel')}
                      size="lg"
                      className="!h-full !w-full !rounded-none !border-0 !shadow-none transition group-hover:brightness-75"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                      <svg className="h-6 w-6 text-white drop-shadow-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                    </div>
                  </button>

                  <div className="flex-1 space-y-1">
                    {isEditingName ? (
                      <input
                        ref={nameInputRef}
                        type="text"
                        value={accountName}
                        maxLength={20}
                        placeholder={t('settings.account.namePlaceholder')}
                        onChange={(e) => {
                          setAccountName(e.target.value);
                          setAccountError(null);
                          setAccountSuccess(null);
                        }}
                        onBlur={() => setIsEditingName(false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setIsEditingName(false);
                        }}
                        className="w-full max-w-[220px] border-b border-white/40 bg-transparent text-lg font-semibold text-white outline-none placeholder:text-white/30 focus:border-white/70"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditingName(true)}
                        className="group/name flex items-center gap-1.5"
                      >
                        <span className="text-lg font-semibold text-white">
                          {accountName.trim() || t('settings.account.emptyName')}
                        </span>
                        <svg className="h-3.5 w-3.5 text-white/30 transition-colors group-hover/name:text-white/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                        </svg>
                      </button>
                    )}
                    <div className="text-base text-white/60">
                      {accountUser?.email ?? t('settings.account.noEmail')}
                    </div>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleAvatarFileChange}
                />

                {accountError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-base text-red-300">
                    {accountError}
                  </div>
                )}
                {accountSuccess && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-base text-emerald-300">
                    {accountSuccess}
                  </div>
                )}

                <GlassButton
                  variant="secondary"
                  className="w-full"
                  disabled={isSavingAccount || isUploadingAvatar}
                  onClick={() => void handleSaveProfile()}
                >
                  {isSavingAccount
                    ? t('settings.account.saving')
                    : t('settings.account.saveAction')}
                </GlassButton>
              </div>
            </SettingsGroup>

            <SettingsGroup
              title={t('settings.account.usageTitle')}
              icon="📊"
              description={t('settings.account.usageDesc')}
            >
              <div className="space-y-4">
                {isLoadingUsage ? (
                  <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-5 text-base text-white/60">
                    {t('settings.account.usageLoading')}
                  </div>
                ) : usageError ? (
                  <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-4 text-base text-red-300">
                    {t('settings.account.usageLoadFailedWithReason', { error: usageError })}
                  </div>
                ) : usageSummary ? (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {usageCards.map((card) => (
                        <div
                          key={card.label}
                          className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4"
                        >
                          <div className="text-base uppercase tracking-[0.18em] text-white/45">
                            {card.label}
                          </div>
                          <div className="mt-3 text-2xl font-semibold text-white">
                            {card.value}
                          </div>
                          <div className="mt-1 text-base text-white/45">{card.foot}</div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-black/10">
                      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3">
                        <div>
                          <div className="text-base font-medium text-white">
                            {t('settings.account.usageRecentTitle')}
                          </div>
                          {usageCycleLabel && (
                            <div className="text-base text-white/45">{usageCycleLabel}</div>
                          )}
                        </div>
                        <Link
                          to="/token-usage"
                          className="rounded-xl border border-white/15 px-3 py-2 text-base !text-white/80 transition-colors hover:bg-white/10 hover:!text-white"
                        >
                          {t('settings.account.usageViewDetails')}
                        </Link>
                      </div>

                      {usageEvents.length > 0 ? (
                        <div className="divide-y divide-white/10">
                          {usageEvents.map((event) => (
                            <div
                              key={event.id}
                              className="flex flex-col gap-2 px-4 py-3 text-base md:flex-row md:items-center md:justify-between"
                            >
                              <div>
                                <div className="font-medium text-white">
                                  {event.meta?.feature ?? event.model}
                                </div>
                                <div className="text-base text-white/45">
                                  {event.model} · {formatDateTime(event.createdAt)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-medium text-white">
                                  {formatNumber(event.totalTokens)} {t('tokenUsage.cards.tokenUnit')}
                                </div>
                                <div className="text-base text-white/45">
                                  {formatUsd(event.costUsd)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="px-4 py-5 text-base text-white/55">
                          {t('settings.account.usageRecentEmpty')}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-5 text-base text-white/60">
                    {t('tokenUsage.noData')}
                  </div>
                )}
              </div>
            </SettingsGroup>

            <SettingsGroup title={t('settings.account.sessionTitle')} icon="🚪">
              <p className="mb-4 text-base text-white/60">
                {t('settings.account.sessionDesc')}
              </p>
              <GlassButton
                variant="danger"
                className="w-full"
                disabled={isLoggingOut}
                onClick={async () => {
                  setIsLoggingOut(true);
                  setAccountError(null);
                  setAccountSuccess(null);

                  try {
                    await logoutAccount();
                    navigate({ to: '/login' });
                  } catch (error) {
                    console.error('Failed to logout:', error);
                    setAccountError(t('settings.account.logoutFailed'));
                    setIsLoggingOut(false);
                  }
                }}
              >
                {isLoggingOut ? t('common.loading') : t('settings.account.logoutAction')}
              </GlassButton>
            </SettingsGroup>
          </div>
        );

      case 'display':
        return (
          <div className="space-y-6">
            <SettingsGroup title={t('settings.display.groupTheme')} icon="🎨">
              <SettingsSelect
                label={t('settings.display.colorTheme')}
                value={display.theme}
                disabled={isResettingWorld}
                onChange={(value) =>
                  updateDisplay({ theme: value as typeof display.theme })
                }
                options={themeOptions}
              />
            </SettingsGroup>

            <SettingsGroup title={t('settings.display.groupLanguageText')} icon="🌐">
              <SettingsSelect
                label={t('settings.display.language')}
                value={display.language}
                description={t('settings.display.languageResetHint')}
                disabled={isResettingWorld}
                onChange={handleLanguageChange}
                options={languageOptions}
                variant="buttons"
              />
            </SettingsGroup>
          </div>
        );

      case 'audio':
        return (
          <div className="space-y-6">
            <SettingsGroup title={t('settings.audio.groupVolume')} icon="🔊">
              <SettingsToggle
                label={t('settings.audio.bgm')}
                value={audio.musicEnabled}
                onChange={(value) => updateAudio({ musicEnabled: value })}
              />
              {canSetVolume && (
                <>
                  <SettingsSlider
                    label={t('settings.audio.masterVolume')}
                    icon="🔊"
                    value={audio.masterVolume}
                    onChange={(value) => updateAudio({ masterVolume: value })}
                  />
                  <SettingsSlider
                    label={t('settings.audio.music')}
                    icon="🎵"
                    value={audio.musicVolume}
                    onChange={(value) => updateAudio({ musicVolume: value })}
                  />
                </>
              )}
            </SettingsGroup>

          </div>
        );

      case 'notifications':
        return (
          <SettingsGroup title={t('settings.notifications.group')} icon="🔔">
            <SettingsToggle
              label={t('settings.notifications.push')}
              description={t('settings.notifications.pushDesc')}
              value={notifications.pushEnabled}
              onChange={(value) => updateNotifications({ pushEnabled: value })}
            />
            <SettingsToggle
              label={t('settings.notifications.email')}
              description={t('settings.notifications.emailDesc')}
              value={notifications.emailEnabled}
              onChange={(value) => updateNotifications({ emailEnabled: value })}
            />
            <SettingsToggle
              label={t('settings.notifications.questReminders')}
              description={t('settings.notifications.questRemindersDesc')}
              value={notifications.questReminders}
              onChange={(value) =>
                updateNotifications({ questReminders: value })
              }
            />
          </SettingsGroup>
        );

      case 'developer':
        return (
          <div className="space-y-6">
            <SettingsGroup title={t('settings.developer.debug')}>
              <SettingsToggle
                label={t('settings.developer.debugMode')}
                description={t('settings.developer.debugModeDesc')}
                value={debugMode}
                onChange={setDebugMode}
                testId="debug-mode-switch"
              />
            </SettingsGroup>
            <SettingsGroup title={t('settings.developer.storyModeTitle')}>
              <SettingsToggle
                label={t('settings.developer.r18Enabled')}
                description={t('settings.developer.r18Description')}
                value={game.nsfwEnabled}
                onChange={(nextNsfwEnabled) => {
                  if (!isResettingWorld) setModalState({ type: 'r18-reset', nextNsfwEnabled });
                }}
              />
            </SettingsGroup>
            <GlassCard>
              <h3 className="text-lg font-semibold text-white/80 mb-4">
                {t('settings.developer.resetWorldTitle')}
              </h3>
              <p className="text-white/60 text-base mb-4">
                {t('settings.developer.resetWorldDesc')}
              </p>
              <div className="space-y-3">
                <GlassButton
                  variant="danger"
                  className="w-full"
                  disabled={!accountUser || isResettingWorld}
                  onClick={() => setModalState({ type: 'world-reset' })}
                >
                  {isResettingWorld ? t('common.loading') : t('settings.developer.resetWorldAction')}
                </GlassButton>
                <p className="text-white/40 text-base">
                  {t('settings.developer.resetWorldFoot')}
                </p>
              </div>
            </GlassCard>

            <GlassCard>
              <h3 className="text-lg font-semibold text-white mb-4">
                {t('settings.developer.playerStateTitle')}
              </h3>
              <div className="space-y-4">
                <GlassButton
                  variant="secondary"
                  className="w-full"
                  onClick={async () => {
                    setIsLoadingState(true);
                    try {
                      const snapshot = await loadPlayerStateSnapshot();
                      setPlayerState(snapshot
                        ? {
                            isInitialized: snapshot.isInitialized,
                            characterName: snapshot.characterName,
                          }
                        : null);
                    } catch (error) {
                      console.error('Failed to fetch player state:', error);
                      setPlayerState(null);
                    } finally {
                      setIsLoadingState(false);
                    }
                  }}
                >
                  {isLoadingState ? t("common.loading") : t('settings.developer.fetchPlayerState')}
                </GlassButton>

                {playerState && (
                  <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-base font-mono">
                    <div className="text-white/60 mb-2">{t('settings.developer.currentState')}</div>
                    <div className="space-y-1 text-white/80">
                      <div>
                        {t('settings.developer.profileInitialized')}{' '}
                        <span
                          className={
                            playerState.isInitialized
                              ? 'text-green-400'
                              : 'text-red-400'
                          }
                        >
                          {playerState.isInitialized ? t('settings.developer.yes') : t('settings.developer.no')}
                        </span>
                      </div>
                      <div>
                        {t('settings.developer.characterName')}{' '}
                        {playerState.characterName || t('settings.developer.notSet')}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </GlassCard>
          </div>
        );

      case 'about':
        return (
          <div className="space-y-6">
            <GlassCard>
              <div className="text-center py-6">
                <div className="text-4xl mb-4">🎮</div>
                <h2 className="text-2xl font-bold text-white mb-2">Anify</h2>
                <p className="text-white/60 mb-4">{t('settings.about.subtitle')}</p>
                <div className="text-base text-white/40 space-y-1">
                  <div>{t('settings.about.version', { version: '0.1.0' })}</div>
                  <div>{t('settings.about.build', { build: 'dev' })}</div>
                </div>
              </div>
            </GlassCard>

            <SettingsGroup title={t('settings.about.resetAllTitle')} icon="⚠️">
              <div className="py-3">
                <p className="text-white/60 text-base mb-4">
                  {t('settings.about.resetAllDesc')}
                </p>
                <GlassButton
                  variant="danger"
                  className="w-full"
                  onClick={() => {
                    setModalState({ type: 'reset-all' });
                  }}
                >
                  {t('settings.about.resetAllAction')}
                </GlassButton>
              </div>
            </SettingsGroup>

            <GlassCard>
              <h3 className="text-lg font-semibold text-white mb-4">{t('settings.about.legalTitle')}</h3>
              <a
                className="block w-full px-4 py-3 rounded-xl hover:bg-white/5 !text-white/70 transition-colors"
                href="/licenses.txt"
                rel="noreferrer"
                target="_blank"
              >
                {t('settings.about.openSourceLicenses')}
              </a>
            </GlassCard>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      <GlassContainer>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {/* Sidebar */}
          <div className="md:col-span-1">
            <GlassCard size="sm" className="sticky top-4">
              <nav className="space-y-1">
                {sections.map((section) => (
                  <button
                    key={section.id}
                    onClick={() => setActiveSection(section.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all ${activeSection === section.id
                        ? 'bg-white/20 text-white'
                        : 'text-white/70 hover:bg-white/5 hover:text-white'
                      }`}
                  >
                    <span>{section.icon}</span>
                    <span>{section.title}</span>
                  </button>
                ))}
              </nav>
            </GlassCard>
          </div>

          {/* Content */}
          <div className="md:col-span-3">{renderContent()}</div>
        </div>
      </GlassContainer>

      {modalState && (
        <GameOverlayPanel
          title={modalTitle}
          onClose={handleModalClose}
          fitContentHeight
          widthClass="w-[92vw] max-w-[460px]"
          closeOnBackdropClick={!isResettingWorld}
        >
          <div className="space-y-5">
            <p className="text-base leading-6 text-white/75">{modalMessage}</p>

            <div className="flex justify-end gap-3">
              {modalState.type === 'error' ? (
                <GlassButton variant="secondary" onClick={handleModalClose}>
                  {t('common.close')}
                </GlassButton>
              ) : (
                <>
                  <GlassButton
                    variant="secondary"
                    onClick={handleModalClose}
                    disabled={isResettingWorld}
                  >
                    {t('common.cancel')}
                  </GlassButton>
                  <GlassButton
                    variant="danger"
                    onClick={handleModalConfirm}
                    disabled={isResettingWorld}
                  >
                    {isResettingWorld ? t('common.loading') : t('common.confirm')}
                  </GlassButton>
                </>
              )}
            </div>
          </div>
        </GameOverlayPanel>
      )}
      {pendingCropUrl && (
        <AvatarCropModal
          imageUrl={pendingCropUrl}
          onConfirm={handleCropConfirm}
          onCancel={handleCropCancel}
        />
      )}
    </>
  );
}
