import { apartmentUrl } from '@/explore-ue/scenes';
import { isLoginPath } from '@/explore-ue/config';
import i18n from '@/i18n';
import { normalizeAppLanguage } from '@/i18n/types';
import { loginWithPassword } from '@/lib/account';
import { getCurrentAuthUser, subscribeAuthState } from '@/lib/auth/current-user';
import { getRemoteSaveRecord } from '@/lib/remote-save-v2';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';

import { PHRASES } from '../../../codex-shell/src/server/debugScript.ts';

interface LocalStates {
  states: { id: string; title: { zh: string; en: string }; path: string }[];
  current: string | null;
}

interface LocalEvent {
  n: number;
  at: string;
  kind: 'tool' | 'run' | 'error';
  name: string;
  ms: number;
  ok: boolean;
  detail: string;
}

type Send = (text: string) => Promise<unknown>;

const KEPT = 50;
const FRAMES_TIMEOUT_MS = 3000;
/** The name of the frame that holds the page beside the panel on a wide screen. */
export const PAGE_FRAME = 'anify-page';
/** `/__local/go/:id` adds it too. */
export const JUMP_PARAMETER = '__state';

let sender: Send | null = null;

/** The conversation of the page that is open, or null while it takes no message. */
export function setSender(next: Send | null): void {
  sender = next;
}

async function request<T>(path: string, method = 'GET'): Promise<T> {
  const response = await fetch(`/__local/${path}`, { method });
  if (!response.ok) throw new Error(`${method} /__local/${path}: ${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

export const readStates = () => request<LocalStates>('states');

export async function signInToTestAccount(): Promise<void> {
  const { email, password } = await request<{ email: string; password: string }>('account');
  // Right after a load, Firebase still reads the session.
  await new Promise<void>((resolve) => { const stop = subscribeAuthState(() => { resolve(); queueMicrotask(() => stop()); }); });
  if (getCurrentAuthUser()?.email !== email) await loginWithPassword(email, password);
}

function createAnify({ states, current }: LocalStates) {
  let calls: LocalEvent[] = [];
  let errors: { at: string; name: string; detail: string }[] = [];
  let next = 0;
  let frames = { fps: 0, at: -Infinity };

  const report = (error: unknown, name = 'page') => {
    errors = [...errors, { at: new Date().toISOString(), name, detail: error instanceof Error ? error.message : String(error) }].slice(-KEPT);
  };

  const readEvents = async () => {
    const page = await request<{ next: number; events: LocalEvent[] }>(`events?after=${next}`);
    next = page.next;
    calls = [...calls, ...page.events.filter(({ kind }) => kind !== 'error')].slice(-KEPT);
    errors = [...errors, ...page.events.filter(({ kind, ok }) => kind === 'error' || !ok)].slice(-KEPT);
  };

  const jump = async (id: string) => {
    const { path } = await request<{ path: string }>(`states/${encodeURIComponent(id)}`, 'POST');
    const url = new URL(path, location.origin);
    url.searchParams.set(JUMP_PARAMETER, id);
    location.assign(url);
  };

  return {
    /** Everything the panel shows, as plain data. */
    read() {
      const game = getRemoteSaveRecord()?.game;
      return {
        language: normalizeAppLanguage(i18n.resolvedLanguage),
        page: location.pathname + location.search,
        states,
        state: current,
        account: getCurrentAuthUser()?.email ?? null,
        world: game?.worldId ?? null,
        area: game?.currentAreaId ?? null,
        phase: game?.resumeCheckpoint.stateNode ?? null,
        /** The finished steps of the prologue, null outside it. */
        prologueStep: game?.adventure?.campaignZero ? game.adventure.turnCount - 1 : null,
        revision: game?.resumeCheckpoint.revision ?? null,
        /** Frames that the engine of the apartment has drawn in the last second, null without a scene. */
        fps: performance.now() - frames.at < FRAMES_TIMEOUT_MS ? frames.fps : null,
        canSend: sender !== null,
        calls,
        errors,
      };
    },
    /** Puts the whole local data back to this state and opens its page. */
    jump,
    /** Once more to the state of the last jump. */
    async again() {
      if (!current) throw new Error('No jump yet.');
      await jump(current);
    },
    /** A new player without a save. */
    reset: () => jump('new'),
    async signIn() {
      await signInToTestAccount();
      if (isLoginPath(location.pathname)) location.assign('/');
    },
    /** Sends a phrase by its name in PHRASES, or any other text, in the open conversation. */
    async send(text: string) {
      if (!sender) throw new Error('This page has no conversation that takes a message now.');
      await sender(Object.hasOwn(PHRASES, text) ? PHRASES[text as keyof typeof PHRASES][normalizeAppLanguage(i18n.resolvedLanguage)] : text);
    },
    phrases: PHRASES,
    report,
    readEvents,
    receiveFrames({ data, origin, source }: MessageEvent) {
      if (data?.type !== 'anify.scene.frames' || typeof data.fps !== 'number') return;
      if (!apartmentUrl || origin !== new URL(apartmentUrl).origin) return;
      if (![...document.querySelectorAll('iframe')].some((frame) => frame.contentWindow === source)) return;
      frames = { fps: data.fps, at: performance.now() };
    },
  };
}

type Anify = ReturnType<typeof createAnify>;

declare global {
  interface Window {
    /** Only with the local start. On a wide screen it is the one of the page in the frame. */
    readonly __anify?: Anify;
  }
}

export function installAnify(local: LocalStates): Anify {
  const own = createAnify(local);
  const page = () => document.querySelector<HTMLIFrameElement>(`iframe[name="${PAGE_FRAME}"]`)?.contentWindow;
  Object.defineProperty(window, '__anify', {
    // A hot reload of this module defines it again.
    configurable: true,
    get() {
      try {
        const framed = page();
        return framed ? framed.__anify : own;
      } catch {
        // The browser shows an error page of its own there.
        return undefined;
      }
    },
  });
  window.addEventListener('message', own.receiveFrames);
  window.addEventListener('error', ({ error, message }) => own.report(error ?? message));
  window.addEventListener('unhandledrejection', ({ reason }) => own.report(reason));
  useGlobalRequestErrorStore.subscribe(({ notice }, { notice: previous }) => {
    if (notice && notice !== previous) own.report(notice.detail, [notice.endpoint, notice.status].filter(Boolean).join(' '));
  });
  // One request at a time, or a slow answer would be counted twice. Without an answer the gateway restarts after a jump.
  const poll = async () => {
    if (!page()) await own.readEvents().catch(() => undefined);
    setTimeout(poll, 1000);
  };
  void poll();
  return own;
}
