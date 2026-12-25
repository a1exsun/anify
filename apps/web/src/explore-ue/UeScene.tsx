import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { dispatchPoint, getVisiblePoints, isCurrentAdapter, type GameHostAdapter } from '@/game-host';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { SceneProgress } from './bridge.ts';
import { connectScene, type SceneConnection, type SceneError } from './connect.ts';

// In memory only, so a reload starts at the UE spawn. UE checks the place again before using it.
const lastAnchors = new Map<string, string>();

interface UeSceneProps {
  /** One adapter is one exploration. Give this component a new `key` together with a new adapter. */
  adapter: GameHostAdapter;
  url: string;
  games: boolean;
  /** True while anything in React covers the scene. */
  paused: boolean;
  onProgress: (progress: SceneProgress) => void;
  onConnected: () => void;
  onPlayable: () => void;
  onFail: (error: SceneError) => void;
}

/** The only UE instance of the page. Mount it after GameHost; unmounting it ends UE. */
export function UeScene({ adapter, url, games, paused, onFail, onProgress, onConnected, onPlayable }: UeSceneProps) {
  const { t } = useAppI18n();
  const [playable, setPlayable] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const suspended = paused || dispatching;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const connectionRef = useRef<SceneConnection | null>(null);
  const onFailRef = useRef(onFail);
  useEffect(() => {
    onFailRef.current = onFail;
  });

  // Listening before paint guarantees that a cached page cannot announce itself unheard.
  useLayoutEffect(() => {
    const anchorKey = adapter.uid;
    const connection = connectScene({
      frame: frameRef.current!,
      hostWindow: window,
      sceneOrigin: new URL(url).origin,
      anchorId: lastAnchors.get(anchorKey) ?? null,
      onProgress,
      onConnected,
      onPlayable: () => { setPlayable(true); onPlayable(); },
      onActivate: (pointId) => {
        if (!isCurrentAdapter(adapter)) return;
        // UE must stop at once, not when the overlay appears after a request.
        connection.setPaused(true);
        setDispatching(true);
        // GameHost shows every failure.
        dispatchPoint(pointId).catch(() => undefined).finally(() => setDispatching(false));
      },
      onAnchor: (anchorId) => lastAnchors.set(anchorKey, anchorId),
      onFail: (error) => onFailRef.current(error),
    });
    connectionRef.current = connection;
    return () => {
      connectionRef.current = null;
      connection.dispose();
    };
  }, [adapter, url, onProgress, onConnected, onPlayable]);

  useLayoutEffect(() => connectionRef.current?.setPaused(suspended), [suspended]);

  // Closing an overlay refreshes the list, so a revoked point disappears.
  useEffect(() => {
    if (suspended) return;
    let stale = false;
    void getVisiblePoints(t('gameHost.adventure')).then((points) => {
      if (!stale && isCurrentAdapter(adapter)) connectionRef.current?.setPoints(points);
    });
    return () => {
      stale = true;
    };
  }, [adapter, games, suspended, t]);

  useEffect(() => {
    // Leave the focus alone when a closed overlay has already returned it to a control.
    if (playable && !suspended && document.activeElement === document.body) frameRef.current?.focus();
  }, [playable, suspended]);

  return (
    <div
      aria-busy={!playable}
      className="absolute inset-0 bg-black"
      data-paused={suspended}
      data-state={playable ? 'playable' : 'loading'}
      data-testid="explore-ue"
    >
      <iframe
        ref={frameRef}
        allow="cross-origin-isolated; autoplay; gamepad"
        className="absolute inset-0 h-full w-full border-0"
        referrerPolicy="origin"
        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
        src={url}
        title={t('exploreUe.frameTitle')}
      />
    </div>
  );
}
