import { useEffect, useRef, useState } from 'react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { SettingsSelect } from '@/components/settings';
import { GlassButton } from '@/components/ui/glass-card';
import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';
import { useSettingsStore } from '@/stores/settingsStore';

import { currentConnection, playsWithOwnModel, readConnections } from './connection';
import { isWelcomed, keepWelcomed, loginAddress, logout as leave, type Account } from './plan';

export function ChatGPTAccount({ account: { email, problem, accounts }, onChange, onLogout }: { account: Account; onChange: () => void; onLogout: () => void }) {
  const { t } = useAppI18n();
  const [id, setId] = useState(accounts.at(-1)?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [welcomed, setWelcomed] = useState(isWelcomed);
  const topRef = useRef<HTMLDivElement>(null);
  // On a phone the menu and the ways to connect fill the first screens.
  useEffect(() => { if (location.hash === '#chatgpt') topRef.current!.scrollIntoView(); }, []);

  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    await work().catch(() => setFailed(true));
    setBusy(false);
  };
  // The debug tools show the page in a frame, where no sign-in may open.
  const login = () => act(async () => window.top!.location.assign(await loginAddress(id)));
  const logout = () => act(async () => {
    await leave();
    onLogout();
    onChange();
  });
  const welcome = () => {
    keepWelcomed();
    setWelcomed(true);
  };

  return (
    <div ref={topRef} className="space-y-3 border-b border-white/5 py-3">
      <p className="text-base text-white/50">{t('create.chatgpt.about')}</p>
      {email ? (
        <>
          <p className="text-base text-white [overflow-wrap:anywhere]">{t('create.chatgpt.signedIn')}<br />{email}</p>
          <div className="grid grid-cols-2 gap-2">
            <ManageUsage />
            <GlassButton className="disabled:opacity-40" disabled={busy} variant="danger" onClick={() => void logout()}>{t('create.chatgpt.logout')}</GlassButton>
          </div>
        </>
      ) : (
        <>
          {accounts.length > 0 && (
            <SettingsSelect
              label={t('create.chatgpt.account')}
              value={id}
              onChange={setId}
              options={[...accounts.map((known) => ({ value: known.id, label: known.email })), { value: '', label: t('create.chatgpt.other') }]}
            />
          )}
          {/* Black with this label is one of the forms that OpenAI asks for. */}
          <button className="min-h-11 w-full rounded-full bg-black px-4 text-base font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-40" disabled={busy} onClick={() => void login()} type="button">
            {t('create.chatgpt.login')}
          </button>
        </>
      )}
      {(failed || problem) && <p className="text-base text-amber-200" role="alert">{t(failed ? 'create.chatgpt.failed' : `create.chatgpt.problem.${problem!}`)}</p>}
      {email && !welcomed && (
        <GameOverlayPanel fitContentHeight title={t('create.chatgpt.welcomeTitle')} onClose={welcome}>
          <p className="text-base leading-6 text-white/85">{t('create.chatgpt.welcome')}</p>
          <GlassButton className="mt-4 min-h-11 w-full" onClick={welcome}>{t('create.chatgpt.gotIt')}</GlassButton>
        </GameOverlayPanel>
      )}
    </div>
  );
}

const USAGE = { href: 'https://chatgpt.com/settings/usage', rel: 'noopener noreferrer', target: '_blank' };

export function ManageUsage({ className = '' }: { className?: string }) {
  const { t } = useAppI18n();
  return (
    <a className={`rounded-lg border border-white/30 bg-white/20 px-3 py-1.5 text-center text-base font-semibold !text-white transition-colors hover:bg-white/30 ${className}`} {...USAGE}>
      {t('create.chatgpt.manage')}
    </a>
  );
}

/** Above the input while the plan answers. */
export function PlanLine() {
  const { t } = useAppI18n();
  return (
    <p className="flex shrink-0 flex-wrap justify-between gap-x-3 rounded-2xl bg-black/55 px-3 text-base leading-6 text-white/85">
      {t('create.chatgpt.using')}
      <a className="!text-white !underline underline-offset-4" {...USAGE}>{t('create.chatgpt.manage')}</a>
    </p>
  );
}

/** The same in the chats and the adventures, where fixed replies or the AI of Anify may answer instead. */
export function PlayingPlanLine() {
  const { user } = useAuth();
  const debugMode = useSettingsStore((state) => state.debugMode);
  return user && !debugMode && playsWithOwnModel(user.uid) && currentConnection(readConnections(user.uid))?.kind === 'chatgpt' ? <PlanLine /> : null;
}
