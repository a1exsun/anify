import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useStore } from 'zustand';

import type { AppLanguage } from '@/i18n/types';
import { useAppI18n } from '@/i18n/useAppI18n';

import { GameHostError } from './contract.ts';
import { connectGame, type GameConnection } from './handshake.ts';
import { acceptNotice, closeActivity, hostStore, installGameHostAdapter, isCurrentAdapter, markStarted, reverifyGame, updateTable, type GameHostAdapter, type HostTable, type TableKey } from './runtime.ts';
import type { Show, Stage, StageChoice } from './stage.ts';
import { MARKED, TableControls } from './TableControls.tsx';

const DENIED_FEATURES = [
  'camera', 'clipboard-read', 'clipboard-write', 'display-capture', 'encrypted-media', 'fullscreen', 'geolocation',
  'microphone', 'midi', 'payment', 'picture-in-picture', 'publickey-credentials-get', 'usb', 'xr-spatial-tracking',
].map((feature) => `${feature} 'none'`).join('; ');

const LEAVE: Pick<StageChoice, 'id' | 'strong'>[] = [{ id: 'exit' }, { id: 'resume', strong: true }];

interface GameHostProps {
  /** Replace the adapter whenever the identity or scene changes; null denies everything. */
  adapter: GameHostAdapter | null;
}

/** Mount once next to the scene. It owns the open game or adventure until it exits or the adapter is replaced. */
export function GameHost({ adapter }: GameHostProps) {
  const { t } = useAppI18n();
  const { activity, failure } = useStore(hostStore);

  useLayoutEffect(() => (adapter ? installGameHostAdapter(adapter) : undefined), [adapter]);

  if (activity?.point) {
    const close = () => closeActivity(activity.id);
    const { AdventureEntry } = activity;
    return createPortal(
      activity.point.kind === 'game' ? (
        <GameOverlay
          key={activity.id}
          activityId={activity.id}
          adapter={adapter}
          awaitingConsent={activity.awaitingConsent === true}
          entryUrl={activity.entryUrl}
          onExit={close}
          pointId={activity.point.pointId}
          started={activity.started}
          table={activity.table}
          title={activity.point.title}
        />
      ) : AdventureEntry && <SceneSuspension key={activity.id} adapter={adapter}><AdventureEntry onClose={close} /></SceneSuspension>,
      document.body,
    );
  }

  return failure && (
    <div
      className="pointer-events-auto fixed bottom-24 left-1/2 z-30 max-w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border border-white/15 bg-black/80 px-4 py-3 text-center text-base text-white shadow-lg backdrop-blur"
      role="alert"
    >
      {t(failure === 'launch' ? 'gameHost.launchFailed' : 'gameHost.interrupted')}
    </div>
  );
}

/** Freezes the scene behind the overlay, except while the player sits at its table, and gives the focus back at the end. */
function SceneSuspension({ adapter, atTable = false, children }: { adapter: GameHostAdapter | null; atTable?: boolean; children: ReactNode }) {
  // Captured while rendering, before any child moves focus, and bound to the adapter that opened the overlay.
  const [snapshot] = useState(() => ({ adapter, focus: document.activeElement }));

  useLayoutEffect(() => {
    if (atTable) return;
    const scene = document.getElementById('app-viewport-root');
    const restoreInput = snapshot.adapter?.suspendInput();
    scene?.toggleAttribute('inert', true);
    return () => {
      scene?.toggleAttribute('inert', false);
      restoreInput?.();
      // Nothing of the overlay keeps the keys from the table.
      (document.activeElement as HTMLElement | null)?.blur();
    };
  }, [atTable, snapshot]);

  useLayoutEffect(() => {
    return () => {
      // A changed account or scene discards the snapshot instead of restoring into the wrong place.
      if (snapshot.adapter && isCurrentAdapter(snapshot.adapter) && snapshot.focus instanceof HTMLElement && snapshot.focus.isConnected) {
        snapshot.focus.focus({ preventScroll: true });
      }
    };
  }, [snapshot]);

  return children;
}

interface GameOverlayProps {
  activityId: number;
  adapter: GameHostAdapter | null;
  awaitingConsent: boolean;
  entryUrl?: string;
  onExit: () => void;
  pointId: string;
  started: boolean;
  table?: HostTable;
  title: string;
}

function GameOverlay({ activityId, adapter, awaitingConsent, entryUrl, onExit, pointId, started, table, title }: GameOverlayProps) {
  const { language, t } = useAppI18n();
  const [confirming, setConfirming] = useState(false);
  const connectionRef = useRef<GameConnection | null>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useLayoutEffect(() => exitRef.current?.focus(), []);

  const seated = table !== undefined;
  const building = table?.ready === false;
  useLayoutEffect(() => {
    if (started && !confirming && !seated) frameRef.current?.focus();
    // Nobody plays on while the player waits for the table.
    connectionRef.current?.setPaused(confirming || building);
  }, [building, confirming, seated, started]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void reverifyGame(activityId);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [activityId]);

  const resume = () => {
    setConfirming(false);
    void reverifyGame(activityId);
  };

  // The scene keeps the focus at the table and passes its keys on. A mark belongs to one row of buttons, and is gone with it.
  const buttons = confirming ? LEAVE : table?.ready ? table.show?.choices ?? [] : [];
  const row = [confirming, ...buttons.map(({ id }) => id)].join('\n');
  const [mark, setMark] = useState({ row, id: '' });
  // Also when the same row comes back later.
  if (mark.row !== row) setMark({ row, id: '' });
  const marked = mark.row === row ? mark.id : '';
  const handleKey = (key: TableKey) => {
    const at = buttons.findIndex(({ id }) => id === marked);
    if (key === 'away') setMark({ row, id: '' });
    // The first key only shows where the player is.
    else if (at < 0) setMark({ row, id: (buttons.find(({ strong }) => strong) ?? buttons[0])?.id ?? '' });
    else if (key !== 'press') setMark({ row, id: buttons[(at + (key === 'next' ? 1 : buttons.length - 1)) % buttons.length].id });
    else if (!confirming) connectionRef.current?.choose(marked);
    else if (marked === 'exit') onExit();
    else resume();
  };
  const handleKeyRef = useRef(handleKey);
  useLayoutEffect(() => { handleKeyRef.current = handleKey; });

  // Read when a message arrives, so that a delayed one meets what the player sees now.
  const canPick = (id: string) => {
    const show = hostStore.getState().activity?.table?.show;
    return show && !show.panel && show.objects.some((object) => object.id === id && object.touch);
  };
  const openTable = (stage: Stage) => updateTable(activityId, {
    ...stage,
    pointId,
    ready: false,
    onReady: (ok) => (ok ? updateTable(activityId, { ready: true }) : closeActivity(activityId, new GameHostError('request-failed'))),
    onPick: (id) => { if (canPick(id)) connectionRef.current?.pick(id); },
    // At once, because the next key may already wait.
    onButton: (key) => flushSync(() => handleKeyRef.current(key)),
    onLeave: () => setConfirming(true),
  });

  return (
    <SceneSuspension adapter={adapter} atTable={seated && !confirming}>
    <div
      aria-label={title}
      aria-modal={!seated}
      className={`fixed inset-0 z-[10000] flex flex-col text-white ${seated ? 'pointer-events-none' : 'bg-black'}`}
      data-testid="game-host"
      role={seated ? 'region' : 'dialog'}
    >
      <div className="flex min-h-0 flex-1 flex-col" inert={confirming || awaitingConsent}>
        {!seated && <div
          className="flex shrink-0 items-center justify-between gap-3 pb-2"
          style={{
            paddingLeft: 'var(--mobile-control-side)',
            paddingRight: 'var(--mobile-action-side)',
            paddingTop: 'var(--mobile-overlay-top)',
          }}
        >
          <div className="min-w-0">
            <div className="truncate text-base font-semibold">{title}</div>
            {entryUrl && (
              <div className="truncate text-base text-white/70" data-testid="game-host-source">
                {t('gameHost.source', { origin: new URL(entryUrl).origin })}
              </div>
            )}
          </div>
          <button
            ref={exitRef}
            className="min-h-11 shrink-0 rounded-lg bg-white/15 px-4 text-base transition-colors hover:bg-white/25"
            onClick={() => (started ? setConfirming(true) : onExit())}
            type="button"
          >
            {t('gameHost.exit')}
          </button>
        </div>}
        {/* A game at the table runs on unseen. It stays inside the window, because WebKit runs the timers of a frame outside it once a second. */}
        <div className={seated ? 'absolute left-0 top-0 size-px opacity-0' : 'relative min-h-0 flex-1'} inert={seated}>
          {entryUrl && (
            <GameFrame
              language={language}
              activityId={activityId}
              connectionRef={connectionRef}
              entryUrl={entryUrl}
              frameRef={frameRef}
              onExitRequest={() => setConfirming(true)}
              onShow={(show) => updateTable(activityId, { show })}
              onStage={openTable}
              title={t('gameHost.frameTitle', { title })}
            />
          )}
          {!started && (
            <div className="absolute inset-0 flex items-center justify-center bg-black text-base text-white/70" role="status">
              {t('gameHost.loading')}
            </div>
          )}
        </div>
        {table && <TableControls marked={marked} onChoose={(id) => connectionRef.current?.choose(id)} onLeave={() => setConfirming(true)} table={table} title={title} />}
      </div>
      {awaitingConsent && (
        <HostDialog
          body={t('gameHost.noticeBody')}
          cancelLabel={t('common.cancel')}
          confirmLabel={t('gameHost.noticeContinue')}
          onCancel={onExit}
          onConfirm={() => acceptNotice(activityId)}
          title={title}
        />
      )}
      {confirming && (
        <HostDialog
          body={t('gameHost.confirmBody')}
          cancelLabel={t('gameHost.resume')}
          confirmLabel={t('gameHost.confirmExit')}
          marked={marked}
          onCancel={resume}
          onConfirm={onExit}
          title={t('gameHost.confirmTitle')}
        />
      )}
    </div>
    </SceneSuspension>
  );
}

interface HostDialogProps {
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  /** The button that the keys of the scene are on. */
  marked?: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}

function HostDialog({ body, cancelLabel, confirmLabel, marked, onCancel, onConfirm, title }: HostDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => cancelRef.current?.focus(), []);

  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4">
      <div
        aria-describedby="game-host-dialog-body"
        aria-labelledby="game-host-dialog-title"
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-white/15 bg-neutral-900 p-5 text-center shadow-lg"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
          // As at the table. Safari does not take Tab to a button.
          if (event.key.startsWith('Arrow')) (document.activeElement === cancelRef.current ? confirmRef : cancelRef).current?.focus();
        }}
        role="alertdialog"
      >
        <h2 className="text-lg font-semibold" id="game-host-dialog-title">{title}</h2>
        <p className="mt-2 text-base text-white/70" id="game-host-dialog-body">{body}</p>
        <div className="mt-5 flex gap-3">
          <button
            ref={confirmRef}
            aria-current={marked === 'exit' || undefined}
            className={`min-h-11 flex-1 rounded-lg bg-red-600 px-3 text-base transition-colors hover:bg-red-500 ${MARKED}`}
            onClick={onConfirm}
            type="button"
          >
            {confirmLabel}
          </button>
          <button
            ref={cancelRef}
            aria-current={marked === 'resume' || undefined}
            className={`min-h-11 flex-1 rounded-lg bg-white/15 px-3 text-base transition-colors hover:bg-white/25 ${MARKED}`}
            onClick={onCancel}
            type="button"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameFrameProps {
  activityId: number;
  connectionRef: RefObject<GameConnection | null>;
  entryUrl: string;
  frameRef: RefObject<HTMLIFrameElement | null>;
  language: AppLanguage;
  onExitRequest: () => void;
  onShow: (show: Show) => void;
  onStage: (stage: Stage) => void;
  title: string;
}

function GameFrame({ activityId, connectionRef, entryUrl, frameRef, title, ...handlers }: GameFrameProps) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  // Listening before paint guarantees that a cached game cannot announce itself unheard.
  useLayoutEffect(() => {
    const connection = connectGame({
      frame: frameRef.current!,
      hostWindow: window,
      language: handlersRef.current.language,
      onStart: () => markStarted(activityId),
      onExitRequest: () => handlersRef.current.onExitRequest(),
      onStage: (stage) => handlersRef.current.onStage(stage),
      onShow: (show) => handlersRef.current.onShow(show),
      onFail: (error) => closeActivity(activityId, error),
    });
    connectionRef.current = connection;
    return () => {
      connectionRef.current = null;
      connection.dispose();
    };
  }, [activityId, connectionRef, frameRef]);

  return (
    <iframe
      ref={frameRef}
      allow={DENIED_FEATURES}
      className="absolute inset-0 h-full w-full border-0"
      referrerPolicy="no-referrer"
      sandbox="allow-scripts"
      src={entryUrl}
      title={title}
    />
  );
}
