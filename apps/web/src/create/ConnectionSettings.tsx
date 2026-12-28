import { useEffect, useRef, useState, type ReactNode } from 'react';

import { SettingsGroup, SettingsInput, SettingsSelect, SettingsToggle } from '@/components/settings';
import { GlassButton } from '@/components/ui/glass-card';
import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';

import { ChatGPTAccount } from './ChatGPT';
import { currentConnection, isServiceUrl, nameOf, readConnections, removeConnection, saveConnection, saveDrawing, savePlaying, type Connection, type Connections } from './connection';
import { DrawingSettings } from './DrawingSettings';
import { failureOf, type FailureReason } from './failure';
import { closeOpenRouterLogin, openRouterLogin, startOpenRouterLogin } from './openrouter';
import { ModelChoice } from './ModelChoice';
import { PLAN_ADDRESS, usePlan } from './plan';
import { loadModels, PROVIDERS, type Endpoint, type Format, type ListedModel, type ProviderId } from './providers';

type Kind = 'chatgpt' | 'key' | 'openrouter' | 'custom';

const FORMATS: { value: Format; label: string }[] = [
  { value: 'chat', label: 'OpenAI Chat Completions' },
  { value: 'responses', label: 'OpenAI Responses' },
  { value: 'messages', label: 'Anthropic Messages' },
];

const kindOf = (using: Connections['using']): Kind => using === 'custom' || using === 'chatgpt' || using === 'openrouter' ? using : 'key';

/** Where the player chooses who does the work while they create. */
export function ConnectionSettings() {
  const { user } = useAuth();
  return user && <ConnectionForm key={user.uid} uid={user.uid} />;
}

function ConnectionForm({ uid }: { uid: string }) {
  const { t } = useAppI18n();
  const [connections, setConnections] = useState(() => readConnections(uid));
  const { data: account, mutate: readAccount } = usePlan();
  const [chosen, setKind] = useState<Kind>(() => openRouterLogin() ? 'openrouter' : location.hash === '#chatgpt' ? 'chatgpt' : kindOf(connections.using));
  // Only the local start has it.
  const kind = chosen === 'chatgpt' && !account ? 'key' : chosen;
  const [provider, setProvider] = useState<ProviderId>(() => kindOf(connections.using) === 'key' ? connections.using as ProviderId ?? 'openai' : 'openai');
  const [login, setLogin] = useState<'waiting' | 'failed' | null>(() => openRouterLogin() && 'waiting');
  const loginRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const back = openRouterLogin();
    if (!back) return;
    // On a phone the menu and the ways to connect fill the first screens.
    loginRef.current?.scrollIntoView();
    let left = false;
    back.then((key) => {
      if (left) return;
      closeOpenRouterLogin();
      setLogin(null);
      if (key) setConnections(saveConnection(uid, { kind: 'key', provider: 'openrouter', key, model: '' }));
    }, () => {
      if (left) return;
      closeOpenRouterLogin();
      setLogin('failed');
    });
    return () => { left = true; };
  }, [uid]);

  const current = currentConnection(connections);
  const target = kind === 'key' ? provider : kind;
  const saved = target === 'custom' || target === 'chatgpt' ? connections[target] : connections.keys[target];

  return (
    <div className="space-y-6">
      <SettingsGroup title={t('create.connection.title')} icon="✨" description={t('create.connection.about')}>
        <p className="text-base text-white/50">{t('create.connection.privacy')}</p>
        <p className="py-3 text-base text-white" role="status">
          {current
            ? t('create.connection.inUse', { name: `${nameOf(current)} · ${current.model}` })
            : t('create.connection.none')}
        </p>
        {current && (
          <SettingsToggle
            label={t('create.connection.playing')}
            description={t('create.connection.playingHint')}
            value={Boolean(connections.playing)}
            onChange={(playing) => setConnections(savePlaying(uid, playing))}
          />
        )}
        <SettingsSelect
          label={t('create.connection.kind')}
          value={kind}
          onChange={(value) => setKind(value as Kind)}
          options={([...account ? ['chatgpt' as const] : [], 'key', 'openrouter', 'custom'] as const).map((value) => ({ value, label: t(`create.connection.kinds.${value}`) }))}
          variant="buttons"
        />
        {kind === 'key' && (
          <SettingsSelect
            label={t('create.connection.provider')}
            value={provider}
            onChange={(value) => setProvider(value as ProviderId)}
            // OpenRouter has a way of its own above.
            options={Object.entries(PROVIDERS).filter(([id]) => id !== 'openrouter').map(([value, { name }]) => ({ value, label: name }))}
          />
        )}
        {kind === 'openrouter' && (
          <div ref={loginRef} className="space-y-3 border-b border-white/5 py-3">
            <p className="text-base text-white/50">{t('create.connection.loginHint')}</p>
            <GlassButton className="w-full disabled:opacity-40" disabled={login === 'waiting'} onClick={() => void startOpenRouterLogin()}>
              {t(login === 'waiting' ? 'create.connection.loginWaiting' : saved ? 'create.connection.loginAgain' : 'create.connection.login')}
            </GlassButton>
            {login === 'failed' && <p className="text-base text-amber-200" role="alert">{t('create.connection.loginFailed')}</p>}
          </div>
        )}
        {target === 'chatgpt' ? (
          <>
            <ChatGPTAccount account={account!} onChange={() => void readAccount()} onLogout={() => setConnections(removeConnection(uid, 'chatgpt'))} />
            {account!.email && <PlanForm key={account!.email} saved={saved?.model} current={current} onSave={(connection) => setConnections(saveConnection(uid, connection))} />}
          </>
        ) : (
          <ServiceForm
            key={`${target} ${saved?.key}`}
            target={target}
            saved={saved}
            current={current}
            onSave={(connection) => setConnections(saveConnection(uid, connection))}
            onRemove={() => setConnections(removeConnection(uid, target))}
          />
        )}
      </SettingsGroup>
      <DrawingSettings connections={connections} onChange={(drawing) => setConnections(saveDrawing(uid, drawing))} />
    </div>
  );
}

/** The local start knows who is signed in, so only the model is left to choose. */
function PlanForm({ saved = '', current, onSave }: { saved?: string; current: Connection | undefined; onSave: (connection: Connection) => void }) {
  const [model, setModel] = useState(saved);
  const endpoint = { format: 'responses' as const, baseUrl: `${location.origin}${PLAN_ADDRESS}/v1`, key: '' };
  return (
    <>
      <ModelField endpoint={endpoint} path="/models" model={model} blind={false} onChange={setModel} />
      <TryAndUse connection={model.trim() ? { kind: 'chatgpt', ...endpoint, model: model.trim() } : null} current={current} onUse={onSave} />
    </>
  );
}

function ServiceForm({ target, saved, current, onSave, onRemove }: {
  target: 'custom' | ProviderId;
  saved: Connections['custom'] | Connections['keys'][ProviderId];
  current: Connection | undefined;
  onSave: (connection: Connection) => void;
  onRemove: () => void;
}) {
  const { t } = useAppI18n();
  const custom = target === 'custom';
  const [replacing, setReplacing] = useState(!saved);
  const [typedKey, setTypedKey] = useState('');
  const [model, setModel] = useState(saved?.model ?? '');
  const [vision, setVision] = useState(saved ? saved.vision : custom || undefined);
  const [format, setFormat] = useState<Format>(saved && 'format' in saved ? saved.format : 'chat');
  const [address, setAddress] = useState(saved && 'baseUrl' in saved ? saved.baseUrl : '');

  const baseUrl = custom ? address.trim().replace(/\/+$/u, '') : PROVIDERS[target].baseUrl;
  // The saved key belongs to the saved host, so it never goes to another one.
  const moved = saved && 'baseUrl' in saved && (!URL.canParse(baseUrl) || new URL(baseUrl).origin !== new URL(saved.baseUrl).origin);
  const kept = replacing || moved ? undefined : saved?.key;
  const key = kept ?? typedKey.trim();
  const keyFits = /^[\x21-\x7e]*$/u.test(key);
  const endpoint = { format: custom ? format : PROVIDERS[target].format, baseUrl, key };
  const reachable = keyFits && (custom ? isServiceUrl(baseUrl) : key !== '');
  const connection: Connection = custom ? { kind: 'custom', ...endpoint, model: model.trim(), vision } : { kind: 'key', provider: target, key, model: model.trim(), vision };

  return (
    <>
      {custom && (
        <>
          <SettingsSelect label={t('create.connection.format')} value={format} onChange={(value) => setFormat(value as Format)} options={FORMATS} />
          <SettingsInput
            label={t('create.connection.address')}
            description={t('create.connection.addressHint')}
            error={address && !isServiceUrl(baseUrl) ? t('create.connection.addressInvalid') : undefined}
            placeholder="https://"
            value={address}
            onChange={setAddress}
          />
        </>
      )}
      {!kept ? (
        <SettingsInput
          label={t(custom ? 'create.connection.keyOptional' : 'create.connection.key')}
          error={keyFits ? undefined : t('create.connection.keyInvalid')}
          placeholder={t('create.connection.keyPlaceholder')}
          value={typedKey}
          onChange={setTypedKey}
          secret
        />
      ) : (
        <div className="border-b border-white/5 py-3">
          <div className="mb-2 text-white">{t('create.connection.savedKey')}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="grow whitespace-nowrap text-base text-white/70">••••••••{kept.length > 12 && kept.slice(-4)}</span>
            <div className="flex gap-2">
              <GlassButton variant="secondary" onClick={() => setReplacing(true)}>{t('create.connection.replace')}</GlassButton>
              <GlassButton variant="danger" onClick={onRemove}>{t('create.connection.remove')}</GlassButton>
            </div>
          </div>
        </div>
      )}
      {!custom && (
        <a className="my-3 block rounded-xl border border-white/15 px-3 py-2 text-center text-base !text-white/80 transition-colors hover:bg-white/10 hover:!text-white" href={PROVIDERS[target].keyPage} rel="noopener noreferrer" target="_blank">
          {t('create.connection.getKey', { name: PROVIDERS[target].name })}
        </a>
      )}
      <ModelField
        endpoint={reachable ? endpoint : null}
        path={custom ? undefined : PROVIDERS[target].models}
        model={model}
        blind={!custom && vision === false}
        onChange={(next, sees) => {
          setModel(next);
          if (!custom) setVision(sees);
        }}
      />
      {custom && <SettingsToggle label={t('create.connection.vision')} description={t('create.connection.visionHint')} value={vision !== false} onChange={setVision} />}
      <TryAndUse connection={reachable && connection.model ? connection : null} current={current} onUse={onSave} />
    </>
  );
}

/** Lets the player choose from the models of the account, or type the name when the service gives no list. */
function ModelField({ endpoint, path, model, blind, onChange }: {
  endpoint: Endpoint | null;
  /** Where a known service lists its models. Any other address gets the key only when the player asks for its list. */
  path?: string;
  model: string;
  blind: boolean;
  onChange: (model: string, vision?: boolean) => void;
}) {
  const { t } = useAppI18n();
  const [listed, setListed] = useState<ListedModel[] | FailureReason | null>(null);
  const [asked, setAsked] = useState('');
  const { format, baseUrl, key } = endpoint ?? {};
  const shown = JSON.stringify(endpoint);
  const mayAsk = path !== undefined || asked === shown;

  useEffect(() => {
    setListed(null);
    if (!format || !baseUrl || key === undefined || !mayAsk) return;
    const stop = new AbortController();
    // Waits until the key is typed to its end.
    const timer = setTimeout(() => {
      loadModels({ format, baseUrl, key }, path, stop.signal).then(setListed, (error: unknown) => {
        if (!stop.signal.aborted) setListed(failureOf(error));
      });
    }, 500);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [format, baseUrl, key, path, mayAsk]);

  const note = (text: ReactNode) => <p className="py-3 text-base text-white/50" role="status">{text}</p>;
  if (!endpoint) return note(t(path ? 'create.connection.modelFirst' : 'create.connection.modelFirstAddress'));
  if (!mayAsk) {
    return (
      <>
        <SettingsInput label={t('create.connection.modelName')} description={t('create.connection.modelReadHint')} value={model} onChange={(next) => onChange(next)} />
        <GlassButton className="my-3 w-full" variant="secondary" onClick={() => setAsked(shown)}>{t('create.connection.modelRead')}</GlassButton>
      </>
    );
  }
  if (listed === null) return note(t('create.connection.modelLoading'));
  return <ModelChoice label={t('create.connection.model')} listed={listed} model={model} blind={blind} onChange={onChange} />;
}

function TryAndUse({ connection, current, onUse }: { connection: Connection | null; current: Connection | undefined; onUse: (connection: Connection) => void }) {
  const { t } = useAppI18n();
  const [tried, setTried] = useState<{ connection: string; result: FailureReason | 'works' | 'testing' } | null>(null);
  const shown = JSON.stringify(connection);
  // What was tried before a change says nothing about the connection as it is now.
  const result = tried?.connection === shown ? tried.result : null;
  const used = connection !== null && shown === JSON.stringify(current);

  const tryIt = async () => {
    setTried({ connection: shown, result: 'testing' });
    // The code for the service is large, so only a test or the creation page loads it.
    const failure = await import('./model').then(({ tryConnection }) => tryConnection(connection!), failureOf);
    setTried((last) => last?.connection === shown ? { connection: shown, result: failure ?? 'works' } : last);
  };

  return (
    <div className="space-y-3 pt-3">
      <p className="text-base text-white/50">{t('create.connection.testHint')}</p>
      <div className="grid grid-cols-2 gap-2">
        <GlassButton className="disabled:opacity-40" variant="secondary" disabled={!connection || result === 'testing'} onClick={() => void tryIt()}>
          {t(result === 'testing' ? 'create.connection.testing' : 'create.connection.test')}
        </GlassButton>
        <GlassButton className="disabled:opacity-40" disabled={!connection || used} onClick={() => onUse(connection!)}>
          {t(used ? 'create.connection.used' : 'create.connection.use')}
        </GlassButton>
      </div>
      <p className={`text-base empty:hidden ${result === 'works' ? 'text-green-300' : 'text-amber-200'}`} role="status">
        {result && result !== 'testing' && (result === 'works' ? t('create.connection.works') : t(`create.failure.${result}`))}
      </p>
    </div>
  );
}
