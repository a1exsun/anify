import type { PublishedRoom } from '@anify/module-contract/room';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import useSWR from 'swr';

import { dispatchPoint, isCurrentAdapter, useHostActive, useTable, useVisiblePoints, type GameHostAdapter } from '@/game-host';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { fetchFromServer } from '@/lib/fetchFromServer';
import { useSound } from '@/stores/sound';

import { BUILD_ROOM_POINT, type SceneDevice, type SceneProgress, type ScenePrompt } from './bridge.ts';
import { connectScene, type SceneConnection, type SceneError } from './connect.ts';
import { panelKey } from './panelKeys.ts';
import { PlacesPanel } from './PlacesPanel.tsx';
import { PromptButton } from './PromptButton.tsx';
import { useSceneSettings } from './sceneSettings.ts';
import { SceneSettingsPanel } from './SceneSettingsPanel.tsx';
import { TouchControls } from './TouchControls.tsx';

// In memory only, so a reload starts at the UE spawn. UE checks the place again before using it.
const lastAnchors = new Map<string, string>();
const ROOM_TIMEOUT_MS = 60_000;
const NO_ROOMS: { rooms: PublishedRoom[] } = { rooms: [] };

/** A panel of the scene. At the computer the games stay open until the player gets up. */
export type SceneSheet = 'settings' | 'games' | 'rooms' | 'computer';

interface UeSceneProps {
  /** One adapter is one exploration. Give this component a new `key` together with a new adapter. */
  adapter: GameHostAdapter;
  url: string;
  /** A room that is still being built in Studio. Its door comes first. */
  draftId?: string;
  games: boolean;
  /** True while anything else in React covers the scene. */
  paused: boolean;
  sheet?: SceneSheet;
  onSheet: (sheet?: SceneSheet) => void;
  onProgress: (progress: SceneProgress) => void;
  onConnected: () => void;
  onPlayable: () => void;
  onFail: (error: SceneError) => void;
}

/** The only UE instance of the page. Mount it after GameHost; unmounting it ends UE. */
export function UeScene({ adapter, url, draftId, games, paused, sheet, onSheet, onFail, onProgress, onConnected, onPlayable }: UeSceneProps) {
  const { t, language } = useAppI18n();
  const navigate = useNavigate();
  const sound = useSound();
  const [playable, setPlayable] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [device, setDevice] = useState<SceneDevice>('keys');
  const [inRoom, setInRoom] = useState(false);
  const [prompt, setPrompt] = useState<string | null>(null);
  const promptRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<ScenePrompt>(null);
  const { settings } = useSceneSettings();
  const table = useTable();
  const active = useHostActive();
  const suspended = paused || dispatching || (sheet !== undefined && !table);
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
  const buildRoom = useMemo(() => import.meta.env.VITE_STUDIO_ORIGIN ? [{ pointId: BUILD_ROOM_POINT, title: t('exploreUe.buildRoom') }] : [], [t]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const connectionRef = useRef<SceneConnection | null>(null);
  const downloadRef = useRef<AbortController>(null);
  const onFailRef = useRef(onFail);
  // Whoever comes to try out a draft stands at the door that leads to it, also after a reload.
  const startRef = useRef(draftId && 'solace:rooms');
  const enteredRef = useRef(false);
  const doorsRef = useRef(doors);
  const activeRef = useRef(active);
  useEffect(() => {
    onFailRef.current = onFail;
    doorsRef.current = doors;
    activeRef.current = active;
  });

  const placePrompt = useCallback(() => {
    const place = placeRef.current;
    promptRef.current?.style.setProperty('--x', String(place?.x));
    promptRef.current?.style.setProperty('--y', String(place?.y));
  }, []);
  useLayoutEffect(placePrompt, [placePrompt, prompt, suspended]);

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
      settings: useSceneSettings.getState().settings,
      onProgress,
      onConnected,
      onPlayable: () => { setPlayable(true); onPlayable(); },
      onActivate: (pointId) => {
        if (!isCurrentAdapter(adapter)) return;
        const door = doorsRef.current.find((candidate) => candidate.pointId === pointId);
        if (door) return void openRoom(pointId, door.room);
        // A room that is still on its way must not open behind the game.
        downloadRef.current?.abort();
        if (pointId === BUILD_ROOM_POINT) return void navigate({ to: '/create/scene' });
        // UE must stop at once, not when the overlay appears after a request.
        connection.setPaused(true);
        setDispatching(true);
        // GameHost shows every failure.
        dispatchPoint(pointId).catch(() => undefined).finally(() => setDispatching(false));
      },
      onAnchor: (anchorId) => {
        lastAnchors.set(anchorKey, anchorId);
        setInRoom(anchorId.startsWith('room:'));
      },
      onDevice: setDevice,
      onPrompt: (next) => {
        placeRef.current = next;
        setPrompt(next.text);
        placePrompt();
      },
      onButton: panelKey,
      onMenu: () => onSheet('settings'),
      onList: (kind) => onSheet(kind === 'game' ? 'games' : 'rooms'),
      onSeated: () => onSheet('computer'),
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
  }, [adapter, url, onProgress, onConnected, onPlayable, onSheet, placePrompt, navigate]);

  useLayoutEffect(() => connectionRef.current?.setPaused(suspended), [suspended]);
  useLayoutEffect(() => connectionRef.current?.setLanguage(language), [language]);
  useLayoutEffect(() => connectionRef.current?.setSound(sound), [sound]);
  useLayoutEffect(() => connectionRef.current?.setSettings(settings), [settings]);

  useEffect(() => {
    if (suspended || !points || !isCurrentAdapter(adapter)) return;
    connectionRef.current?.setPoints([
      ...points,
      ...doors.map(({ pointId, title }) => ({ pointId, title, kind: 'room' as const })),
      ...buildRoom.map((point) => ({ ...point, kind: 'room' as const })),
    ]);
  }, [adapter, points, doors, buildRoom, suspended]);

  // After the effect above has put the draft at the door. Only once, so nobody who has left the room is pulled back in.
  useEffect(() => {
    if (!playable || suspended || !points || !draft || enteredRef.current) return;
    enteredRef.current = true;
    connectionRef.current?.useDoor(`room:draft:${draft.id}`);
  }, [playable, suspended, points, draft]);

  /** The scene hears nothing in a pause, so it goes on first. */
  const leaveSheet = (then?: (connection: SceneConnection) => void) => {
    flushSync(() => onSheet(undefined));
    if (connectionRef.current) then?.(connectionRef.current);
  };
  const play = (pointId: string) => {
    // GameHost shows every failure.
    void dispatchPoint(pointId).catch(() => undefined).finally(() => { if (sheet === 'games') onSheet(undefined); });
  };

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
    // Leave the focus alone when a closed overlay has already returned it to a control.
    if (playable && !suspended && document.activeElement === document.body) frameRef.current?.focus();
  }, [playable, suspended, show]);

  useEffect(() => {
    // The keys go to the panel, and back to the scene after it. A game and the painting give the focus back themselves.
    if (suspended && !activeRef.current && document.activeElement instanceof HTMLElement && !document.activeElement.closest('[data-panel]')) document.activeElement.blur();
  }, [suspended]);
  useEffect(() => {
    if (!suspended || active) return;
    const close = ({ key }: KeyboardEvent) => { if (key === 'Escape') panelKey('back'); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [suspended, active]);

  const free = playable && !suspended && !seated;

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
      {free && device === 'touch' && <TouchControls connectionRef={connectionRef} />}
      {free && prompt !== null && <PromptButton ref={promptRef} device={device} text={prompt} onUse={() => connectionRef.current?.press('interact', true)} />}
      {!active && sheet === 'settings' && (
        <SceneSettingsPanel inRoom={inRoom} touch={device === 'touch'} onClose={() => leaveSheet()} onGo={(where) => leaveSheet((connection) => connection.go(where))} />
      )}
      {!active && (sheet === 'games' || sheet === 'computer') && (
        <PlacesPanel
          kind="games"
          places={points?.filter(({ kind }) => kind === 'game') ?? []}
          onChoose={play}
          onClose={() => leaveSheet((connection) => { if (sheet === 'computer') connection.go('stand'); })}
        />
      )}
      {!active && sheet === 'rooms' && (
        <PlacesPanel
          kind="rooms"
          places={[...doors.map(({ pointId, title, room }) => ({ pointId, title, picture: room.preview })), ...buildRoom]}
          onChoose={(pointId) => pointId === BUILD_ROOM_POINT ? void navigate({ to: '/create/scene' }) : leaveSheet((connection) => connection.useDoor(pointId))}
          onClose={() => leaveSheet()}
        />
      )}
    </div>
  );
}
