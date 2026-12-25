import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from 'zustand';

import { useAppI18n } from '@/i18n/useAppI18n';

import { connectGame, type GameConnection } from './handshake.ts';
import { acceptNotice, closeActivity, hostStore, installGameHostAdapter, isCurrentAdapter, markStarted, reverifyGame, type GameHostAdapter } from './runtime.ts';

const DENIED_FEATURES = [
  'camera', 'clipboard-read', 'clipboard-write', 'display-capture', 'encrypted-media', 'fullscreen', 'geolocation',
  'microphone', 'midi', 'payment', 'picture-in-picture', 'publickey-credentials-get', 'usb', 'xr-spatial-tracking',
].map((feature) => `${feature} 'none'`).join('; ');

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
      <SceneSuspension key={activity.id} adapter={adapter}>
        {activity.point.kind === 'game' ? (
          <GameOverlay
            activityId={activity.id}
            awaitingConsent={activity.awaitingConsent === true}
            entryUrl={activity.entryUrl}
            onExit={close}
            started={activity.started}
            title={activity.point.title}
          />
        ) : AdventureEntry && <AdventureEntry onClose={close} />}
      </SceneSuspension>,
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

/** Freezes the scene behind the overlay and gives input and focus back exactly once. */
function SceneSuspension({ adapter, children }: { adapter: GameHostAdapter | null; children: ReactNode }) {
  // Captured while rendering, before any child moves focus, and bound to the adapter that opened the overlay.
  const [snapshot] = useState(() => ({ adapter, focus: document.activeElement }));

  useLayoutEffect(() => {
    const scene = document.getElementById('app-viewport-root');
    const restoreInput = snapshot.adapter?.suspendInput();
    scene?.toggleAttribute('inert', true);

    return () => {
      scene?.toggleAttribute('inert', false);
      restoreInput?.();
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
  awaitingConsent: boolean;
  entryUrl?: string;
  onExit: () => void;
  started: boolean;
  title: string;
}

function GameOverlay({ activityId, awaitingConsent, entryUrl, onExit, started, title }: GameOverlayProps) {
  const { t } = useAppI18n();
  const [confirming, setConfirming] = useState(false);
  const connectionRef = useRef<GameConnection | null>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useLayoutEffect(() => exitRef.current?.focus(), []);

  useLayoutEffect(() => {
    if (started && !confirming) frameRef.current?.focus();
    connectionRef.current?.setPaused(confirming);
  }, [confirming, started]);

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

  return (
    <div
      aria-label={title}
      aria-modal="true"
      className="fixed inset-0 z-[10000] flex flex-col bg-black text-white"
      data-testid="game-host"
      role="dialog"
    >
      <div className="flex min-h-0 flex-1 flex-col" inert={confirming || awaitingConsent}>
        <div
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
        </div>
        <div className="relative min-h-0 flex-1">
          {entryUrl && (
            <GameFrame
              activityId={activityId}
              connectionRef={connectionRef}
              entryUrl={entryUrl}
              frameRef={frameRef}
              onExitRequest={() => setConfirming(true)}
              title={t('gameHost.frameTitle', { title })}
            />
          )}
          {!started && (
            <div className="absolute inset-0 flex items-center justify-center bg-black text-base text-white/70" role="status">
              {t('gameHost.loading')}
            </div>
          )}
        </div>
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
          onCancel={resume}
          onConfirm={onExit}
          title={t('gameHost.confirmTitle')}
        />
      )}
    </div>
  );
}

interface HostDialogProps {
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}

function HostDialog({ body, cancelLabel, confirmLabel, onCancel, onConfirm, title }: HostDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => cancelRef.current?.focus(), []);

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-4">
      <div
        aria-describedby="game-host-dialog-body"
        aria-labelledby="game-host-dialog-title"
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-white/15 bg-neutral-900 p-5 text-center shadow-lg"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
        role="alertdialog"
      >
        <h2 className="text-lg font-semibold" id="game-host-dialog-title">{title}</h2>
        <p className="mt-2 text-base text-white/70" id="game-host-dialog-body">{body}</p>
        <div className="mt-5 flex gap-3">
          <button
            className="min-h-11 flex-1 rounded-lg bg-red-600 px-3 text-base transition-colors hover:bg-red-500"
            onClick={onConfirm}
            type="button"
          >
            {confirmLabel}
          </button>
          <button
            ref={cancelRef}
            className="min-h-11 flex-1 rounded-lg bg-white/15 px-3 text-base transition-colors hover:bg-white/25"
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
  onExitRequest: () => void;
  title: string;
}

function GameFrame({ activityId, connectionRef, entryUrl, frameRef, onExitRequest, title }: GameFrameProps) {
  const onExitRequestRef = useRef(onExitRequest);
  useEffect(() => {
    onExitRequestRef.current = onExitRequest;
  });

  // Listening before paint guarantees that a cached game cannot announce itself unheard.
  useLayoutEffect(() => {
    const connection = connectGame({
      frame: frameRef.current!,
      hostWindow: window,
      onStart: () => markStarted(activityId),
      onExitRequest: () => onExitRequestRef.current(),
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
