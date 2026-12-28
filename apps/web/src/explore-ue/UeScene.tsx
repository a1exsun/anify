import type { PublishedRoom } from '@anify/module-contract/room';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';

import { dispatchPoint, isCurrentAdapter, useTable, useVisiblePoints, type GameHostAdapter } from '@/game-host';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { fetchFromServer } from '@/lib/fetchFromServer';
import { useSound } from '@/stores/sound';

import { BUILD_ROOM_POINT, type SceneProgress } from './bridge.ts';
import { connectScene, type SceneConnection, type SceneError } from './connect.ts';

// In memory only, so a reload starts at the UE spawn. UE checks the place again before using it.
const lastAnchors = new Map<string, string>();
const ROOM_TIMEOUT_MS = 60_000;
const NO_ROOMS: { rooms: PublishedRoom[] } = { rooms: [] };

interface UeSceneProps {
  /** One adapter is one exploration. Give this component a new `key` together with a new adapter. */
  adapter: GameHostAdapter;
  url: string;
  /** A room that is still being built in Studio. Its door comes first. */
  draftId?: string;
  games: boolean;
  /** True while anything in React covers the scene. */
  paused: boolean;
  /** What the scene last said with `onMenu`. */
  menuOpen: boolean;
  onMenu: (open: boolean) => void;
  onProgress: (progress: SceneProgress) => void;
  onConnected: () => void;
  onPlayable: () => void;
  onFail: (error: SceneError) => void;
}

/** The only UE instance of the page. Mount it after GameHost; unmounting it ends UE. */
export function UeScene({ adapter, url, draftId, games, paused, menuOpen, onMenu, onFail, onProgress, onConnected, onPlayable }: UeSceneProps) {
  const { t, language } = useAppI18n();
  const navigate = useNavigate();
  const sound = useSound();
  const [playable, setPlayable] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const suspended = paused || dispatching;
  const points = useVisiblePoints(adapter, games, suspended);
  // Without an answer the door has no sign, and SWR asks again.
  const { data: { rooms } = NO_ROOMS } = useSWR(['rooms', adapter], () =>
    api.request('/v1/rooms', { cache: 'no-store', suppressGlobalError: true }) as Promise<{ rooms: PublishedRoom[] }>, { revalidateOnFocus: false });
  // A draft that Studio does not have is no reason to stop anybody at the door.
  const { data: draft } = useSWR(draftId && ['draft', draftId, adapter], async () => {
    const response = await fetchFromServer(`${import.meta.env.VITE_STUDIO_ORIGIN}/room/${draftId}/room.json`, { cache: 'no-store' });
    return response.ok ? await response.json() as PublishedRoom : null;
  });
  const doors = useMemo(() => [
    // A draft may have the ID of a published room that it is to replace.
    ...(draft ? [{ pointId: `room:draft:${draft.id}`, title: t('exploreUe.draft', { name: draft.name[language] }), room: draft }] : []),
    ...rooms.map((room) => ({ pointId: `room:${room.id}`, title: room.name[language], room })),
  ], [draft, rooms, language, t]);
  const table = useTable();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const connectionRef = useRef<SceneConnection | null>(null);
  const downloadRef = useRef<AbortController>(null);
  const onFailRef = useRef(onFail);
  // Whoever comes to try out a draft stands at the door that leads to it, also after a reload.
  const startRef = useRef(draftId && 'solace:rooms');
  const enteredRef = useRef(false);
  const doorsRef = useRef(doors);
  useEffect(() => {
    onFailRef.current = onFail;
    doorsRef.current = doors;
  });

  // Listening before paint guarantees that a cached page cannot announce itself unheard.
  useLayoutEffect(() => {
    const anchorKey = adapter.uid;
    // The player walks on meanwhile. Only the room that was chosen last arrives, and only in this scene.
    const openRoom = async (pointId: string, room: PublishedRoom) => {
      downloadRef.current?.abort();
      const { signal } = downloadRef.current = new AbortController();
      const model = await fetchFromServer(room.model, { signal: AbortSignal.any([signal, AbortSignal.timeout(ROOM_TIMEOUT_MS)]) })
        .then((response) => response.ok ? response.arrayBuffer() : null).catch(() => null);
      if (signal.aborted || !isCurrentAdapter(adapter)) return;
      connection.openRoom({ pointId, spawn: room.spawn, noCollision: room.noCollision ?? [], model });
    };
    const connection = connectScene({
      frame: frameRef.current!,
      hostWindow: window,
      sceneOrigin: new URL(url).origin,
      anchorId: startRef.current ?? lastAnchors.get(anchorKey) ?? null,
      onProgress,
      onConnected,
      onPlayable: () => { setPlayable(true); onPlayable(); },
      onActivate: (pointId) => {
        if (!isCurrentAdapter(adapter)) return;
        const door = doorsRef.current.find((candidate) => candidate.pointId === pointId);
        if (door) return void openRoom(pointId, door.room);
        // A room that is still on its way must not open behind the game.
        downloadRef.current?.abort();
        if (pointId === BUILD_ROOM_POINT) return void navigate({ to: '/create' });
        // UE must stop at once, not when the overlay appears after a request.
        connection.setPaused(true);
        setDispatching(true);
        // GameHost shows every failure.
        dispatchPoint(pointId).catch(() => undefined).finally(() => setDispatching(false));
      },
      onAnchor: (anchorId) => lastAnchors.set(anchorKey, anchorId),
      onMenu,
      onFail: (error) => onFailRef.current(error),
    });
    connectionRef.current = connection;
    // mobileViewport.ts sends a resize after it has set this value.
    const syncInset = () => connection.setInsetTop(parseFloat(document.documentElement.style.getPropertyValue('--ios-scroll-target')) || 0);
    syncInset();
    window.addEventListener('resize', syncInset);
    return () => {
      window.removeEventListener('resize', syncInset);
      connectionRef.current = null;
      downloadRef.current?.abort();
      connection.dispose();
    };
  }, [adapter, url, onProgress, onConnected, onPlayable, onMenu, navigate]);

  useLayoutEffect(() => connectionRef.current?.setPaused(suspended), [suspended]);
  useLayoutEffect(() => connectionRef.current?.setLanguage(language), [language]);
  useLayoutEffect(() => connectionRef.current?.setSound(sound), [sound]);

  useEffect(() => {
    if (suspended || !points || !isCurrentAdapter(adapter)) return;
    connectionRef.current?.setPoints([
      ...points,
      ...doors.map(({ pointId, title }) => ({ pointId, title, kind: 'room' as const })),
      ...(import.meta.env.VITE_STUDIO_ORIGIN ? [{ pointId: BUILD_ROOM_POINT, title: t('exploreUe.buildRoom'), kind: 'room' as const }] : []),
    ]);
  }, [adapter, points, doors, suspended, t]);

  // After the effect above has put the draft at the door. Only once, so nobody who has left the room is pulled back in.
  useEffect(() => {
    if (!playable || suspended || !points || !draft || enteredRef.current) return;
    enteredRef.current = true;
    connectionRef.current?.useDoor(`room:draft:${draft.id}`);
  }, [playable, suspended, points, draft]);

  const seated = table !== undefined;
  // After the layout effect above has let the scene go on. Every show makes a new table object, but its callbacks stay good.
  useEffect(() => {
    if (!seated) return;
    // The list of the page opens a game too, and then the scene has not said so.
    downloadRef.current?.abort();
    return connectionRef.current?.openTable(table);
  }, [seated]);

  const show = table?.ready ? table.show : undefined;
  useEffect(() => {
    if (show) connectionRef.current?.show(show);
  }, [show]);

  useEffect(() => {
    // Leave the focus alone when a closed overlay has already returned it to a control. A menu of the scene removes the button that had it.
    if (playable && !suspended && document.activeElement === document.body) frameRef.current?.focus();
  }, [playable, suspended, show, menuOpen]);

  // On an iPhone the page also lies under the bars of Safari, where nobody could touch the hand at the bottom of the table.
  return (
    <div
      aria-busy={!playable}
      className={`${seated ? 'fixed' : 'absolute'} inset-0 bg-black`}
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
