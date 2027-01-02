import { createFileRoute, useLocation, useNavigate } from '@tanstack/react-router';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { paintingActions } from '@/adventure-entry/painting';
import { getPaintingState, getRemoteSaveRecord } from '@/lib/remote-save-v2';
import { AdventureEntry } from '@/adventure-entry';
import { useEntering } from '@/adventure-entry/useAdventureEntry';
import { ExploreDock } from '@/components/ExploreDock';
import { useAuth } from '@/contexts/AuthContext';
import { useTriedDraft } from '@/create/useTriedDraft';
import { apartmentIssue } from '@/explore-ue/config';
import { draftSearch } from '@/explore-ue/draft';
import type { SceneProgress } from '@/explore-ue/bridge';
import { loadHistory } from '@/explore-ue/timing';
import type { SceneError } from '@/explore-ue/connect';
import { apartmentUrl } from '@/explore-ue/scenes';
import { startApartmentSession } from '@/explore-ue/session';
import { SceneStatus, type SceneStage } from '@/explore-ue/SceneStatus';
import { UeScene, type SceneSheet } from '@/explore-ue/UeScene';
import { createGameHostAdapter, GameHost, PointDirectory, useTable } from '@/game-host';
import { useSave } from '@/hooks/useSave';
import { useAppI18n } from '@/i18n/useAppI18n';
import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { reportSceneFailure } from '@/lib/observability/reports';
import { noteScene } from '@/lib/observability/sceneRecord';
import { usePanelStore } from '@/stores/panelStore';

export const Route = createFileRoute('/_game/_trpg/explore')({
  component: ExplorePage,
  validateSearch: draftSearch,
});

const OpenEntry = createContext<(from: Element | null) => void>(() => {});

/** What GameHost opens for the painting: hands it to the page at once, because GameHost goes when the scene fails. */
function EntryOnPage({ onClose }: { onClose: () => void }) {
  const open = useContext(OpenEntry);
  const [from] = useState(() => document.activeElement);
  useLayoutEffect(() => {
    open(from);
    onClose();
  }, [open, from, onClose]);
  return null;
}

function ExplorePage() {
  const { user } = useAuth();
  const { save, isLoading, mutate } = useSave();
  const active = useLocation({ select: ({ pathname }) => pathname === '/explore' });
  const { room: draftId, world: draftWorldId } = Route.useSearch();
  const navigate = useNavigate();
  const madeDraft = useTriedDraft();
  const [attempt, retry] = useState(0);
  const [forward, setForward] = useState(false);
  const entering = useEntering();
  const [mountedByEntry] = useState(entering);
  const [choice, choose] = useState<{ entry: string; open: boolean }>();
  // The painting lies over the page and not in the scene, because it needs no scene and a failure of one must not take what the player is writing. The link of a draft world opens it at once.
  const entry = user && save && `${user.uid}:${draftWorldId ?? ''}`;
  const entryOpen = !!entry && (choice?.entry === entry ? choice.open : !!draftWorldId);
  const openerRef = useRef<Element | null>(null);
  const openEntry = useCallback((from: Element | null) => {
    if (!entry) return;
    openerRef.current = from;
    choose({ entry, open: true });
  }, [entry]);
  useLayoutEffect(() => {
    if (!entryOpen && openerRef.current instanceof HTMLElement) openerRef.current.focus({ preventScroll: true });
  }, [entryOpen]);
  if (!active || !user) return null;
  // The new save remounts this page just before it moves on to /adventure. Only a failed entry needs the scene again.
  if (mountedByEntry && entering) return <SceneStatus stage="save" />;
  const reopen = entry && draftWorldId ? () => openEntry(null) : undefined;
  const issue = apartmentIssue(apartmentUrl, window.location.origin, window.crossOriginIsolated, Boolean(navigator.gpu));
  return (
    <OpenEntry value={openEntry}>
      <div className="contents" inert={entryOpen}>
        {issue || !apartmentUrl ? <Failure code={issue ?? 'unconfigured'} openEntry={reopen} />
          : save ? <Apartment key={`${user.uid}:${attempt}`} uid={user.uid} draftId={draftId} entryOpen={entryOpen} openEntry={reopen} url={apartmentUrl} forward={forward} retryForward={() => { setForward(true); retry(attempt + 1); }} games={paintingActions(save, getPaintingState()).canSwitch} retry={() => retry(attempt + 1)} />
            : isLoading ? <SceneStatus stage="save" /> : <Failure stage="save" code="save" retry={() => void mutate().catch(() => {})} />}
      </div>
      {entryOpen && <AdventureEntry key={entry} onClose={() => choose({ entry, open: false })} onLeave={draftWorldId && madeDraft ? () => void navigate({ to: '/create/$draftId', params: { draftId: madeDraft } }) : undefined} />}
    </OpenEntry>
  );
}

function Apartment({ uid, draftId, entryOpen, openEntry, url, retry, games, forward, retryForward }: { forward: boolean; retryForward: () => void; games: boolean; uid: string; draftId?: string; entryOpen: boolean; openEntry?: () => void; url: string; retry: () => void }) {
  const [stage, setStage] = useState<SceneStage>('session');
  const [progress, setProgress] = useState<(SceneProgress & { at: number })>();
  const report = useCallback((p: SceneProgress) => setProgress({ ...p, at: performance.now() }), []);
  const sceneUrl = useMemo(() => {
    const target = new URL(url);
    if (forward) target.searchParams.set('tier', 'forward');
    return target.href;
  }, [url, forward]);
  const historyKey = 'apartment:' + import.meta.env.VITE_RELEASE_SHA + ':' + forward;
  const [samples] = useState(() => loadHistory(historyKey));
  const [start, setStart] = useState<number>();
  const started = useRef<number | null>(null);
  const connected = useCallback(() => {
    started.current = performance.now();
    setStart(started.current);
    setStage('firstFrame');
  }, []);
  const playable = useCallback(() => {
    if (started.current !== null) loadHistory(historyKey, (performance.now() - started.current) / 1000);
    started.current = null;
    setStage('playable');
  }, [historyKey]);
  const [error, fail] = useState<SceneError | `session-${string}` | null>(null);
  const gamePanelOpen = usePanelStore((state) => state.activePanel !== null);
  const closePanel = usePanelStore((state) => state.closePanel);
  const panelOpen = gamePanelOpen || entryOpen;
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [sheet, setSheet] = useState<SceneSheet>();
  // The table of a game takes the whole screen, and the game has buttons of its own.
  const seated = useTable() !== undefined;
  const [opened] = useState(Date.now);
  const step = seated ? 'table' : stage;
  useEffect(() => { if (!error) return noteScene(step, opened); }, [step, opened, error]);
  const suspendInput = useCallback(() => {
    setOverlayOpen(true);
    return () => setOverlayOpen(false);
  }, []);
  // Keep the port alive when a pending turn settles. Recheck the save at launch.
  const adapter = useMemo(() => createGameHostAdapter({
    uid, suspendInput, AdventureEntry: EntryOnPage,
    canPlay: () => {
      const record = getRemoteSaveRecord();
      return record?.uid === uid && paintingActions(record.game, getPaintingState()).canSwitch;
    },
  }), [uid, suspendInput]);
  useEffect(() => {
    if (error) return;
    return startApartmentSession(window.location.origin, import.meta.env.VITE_WEB_ORIGIN, url, uid, getCurrentAuthUser, () => setStage(current => current === 'session' ? 'connecting' : current), reason => fail(`session-${reason}`));
  }, [uid, url, error]);
  if (error) return <Failure openEntry={openEntry} progress={progress} compatible={!forward && ['first-frame-timeout', 'gpu-lost', 'load'].includes(error) ? retryForward : undefined} stage={stage} code={error} retry={error === 'unsupported' ? undefined : retry} />;
  return (
    <div className="relative size-full overflow-hidden bg-black">
      {stage !== 'session' && <>
        <GameHost adapter={adapter} />
        <UeScene adapter={adapter} draftId={draftId} onProgress={report} onConnected={connected} onPlayable={playable} sheet={sheet} onSheet={setSheet} games={games} onFail={fail} paused={overlayOpen || panelOpen} url={sceneUrl} />
        {/* Stays behind the painting, which gives the focus back to its button. */}
        {!seated && !sheet && !gamePanelOpen && <PointDirectory adapter={adapter} games={games} />}
      </>}
      {!overlayOpen && !panelOpen && !seated && !sheet && <SceneStatus progress={progress} samples={samples} start={start} stage={stage} retry={retry} />}
      {/* The display of the computer fills the screen. */}
      {!seated && sheet !== 'computer' && <ExploreDock settingsOpen={sheet === 'settings'} onPanel={() => setSheet(undefined)} onSettings={() => { closePanel(); setSheet('settings'); }} />}
    </div>
  );
}

function Failure({ code, retry, stage, progress, compatible, openEntry }: { openEntry?: () => void; progress?: SceneProgress & { at: number }; compatible?: () => void; code: string; stage?: SceneStage; retry?: () => void }) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const madeDraft = useTriedDraft();
  useEffect(() => reportSceneFailure(code, stage ?? 'check'), [code, stage]);
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-auto bg-black p-4 pt-[calc(1rem+var(--ios-scroll-target,0px))] pl-16 text-white sm:pl-4" data-code={code} data-testid="explore-ue-failed" role="alert">
      <div className="max-w-sm text-center">
        <h2 className="text-lg font-semibold">{t('exploreUe.failedTitle')}</h2>
        <p className="mt-2 text-base text-white/80">{t([`exploreUe.${code.startsWith('session-') ? 'session' : code}`, 'exploreUe.failedBody'])}</p>
        <SceneStatus progress={progress} stage={stage ?? 'check'} code={code} />
        {compatible && <button className="mt-4 min-h-11 w-full rounded-lg bg-white px-4 text-black" onClick={compatible} type="button">{t('exploreUe.forward')}</button>}
        {openEntry && <button className="mt-4 min-h-11 w-full rounded-lg bg-white px-4 text-black" onClick={openEntry} type="button">{t('adventureEntry.title')}</button>}
        <div className="mt-5 flex gap-3">
          {retry && <button className="min-h-11 flex-1 rounded-lg bg-white/25 px-3" onClick={retry} type="button">{t('exploreUe.retry')}</button>}
          <button className="min-h-11 flex-1 rounded-lg bg-white/15 px-3" onClick={() => void navigate(madeDraft ? { to: '/create/$draftId', params: { draftId: madeDraft } } : { to: '/' })} type="button">{t(madeDraft ? 'create.back' : 'exploreUe.home')}</button>
        </div>
      </div>
    </div>
  );
}
