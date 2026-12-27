import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ComponentType } from 'react';

import { GlassButton } from '@/components/ui/glass-card';
import { useGameData } from '@/contexts/GameDataContext';
import { useGmConversation } from '@/contexts/GmConversationContext';
import { isLoginPath } from '@/explore-ue/config';
import { isolationConfigured } from '@/explore-ue/scenes';

import { PAGE_FRAME, setSender } from './anify';
import './dev.css';
import { TEXT } from './text';

const wide = matchMedia('(min-width: 900px) and (min-height: 600px)');
// The page moves into the frame or out of it, and either way it starts anew.
wide.addEventListener('change', () => location.reload());

/** Shows the panel over a page as wide as a phone, and on a wide screen beside it. */
export function withDevTools<Props extends object>(Page: ComponentType<Props>) {
  return function DevTools(props: Props) {
    if (window.parent !== window) return <Page {...props} />;
    if (wide.matches) return <Beside />;
    return <><Page {...props} /><Over /></>;
  };
}

/** Gives `window.__anify.send` the conversation of the open page. */
export function DevSender() {
  const { pathname } = useLocation();
  const gm = useGmConversation();
  const home = useGameData();
  useEffect(() => {
    const story = pathname === '/adventure' && gm.ready && !gm.ended && !gm.streaming && !gm.recovering;
    const chat = pathname === '/' && home.chatReady && !home.chatStreaming;
    setSender(story ? gm.sendMessage : chat ? (text) => home.sendMessage(text, () => undefined) : null);
    return () => setSender(null);
  });
  return null;
}

function Over() {
  const [open, setOpen] = useState(false);
  const { language } = useSnapshot();
  if (open) return <Panel onClose={() => setOpen(false)} />;
  return <button aria-label={TEXT[language].open} className="dev-panel-handle" data-testid="dev-panel-open" onClick={() => setOpen(true)} type="button" />;
}

/** The page gets a frame, because its breakpoints and lengths follow the width of its window. */
function Beside() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src] = useState(location.href);
  const { language } = useSnapshot();
  useEffect(() => {
    const timer = setInterval(() => {
      let address = '/login';
      try {
        const page = frame.current!.contentWindow!.location;
        if (page.href === 'about:blank') return;
        address = page.pathname + page.search;
      } catch {
        // An isolated page may not frame a login page, which is never isolated, so the browser has put an error there.
      }
      if (address === location.pathname + location.search) return;
      // Only the outer document decides whether the frame is isolated, so it changes together with the page.
      if (isolationConfigured && isLoginPath(address) !== isLoginPath(location.pathname)) location.replace(address);
      // Not the method of `history`, which the router watches: a reload shall open the same page, nothing more.
      else History.prototype.replaceState.call(history, null, '', address);
    }, 200);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="dev-panel-beside">
      <iframe allow="cross-origin-isolated; autoplay; gamepad" name={PAGE_FRAME} ref={frame} src={src} title={TEXT[language].frame} />
      <Panel />
    </div>
  );
}

function useSnapshot() {
  const [snapshot, setSnapshot] = useState(() => window.__anify?.read());
  useEffect(() => {
    // While the page loads, the last answer stays.
    const timer = setInterval(() => setSnapshot((last) => window.__anify?.read() ?? last), 300);
    return () => clearInterval(timer);
  }, []);
  return snapshot ?? EMPTY;
}

const EMPTY = {
  language: 'zh', page: null, state: null, account: null, world: null, area: null, phase: null, prologueStep: null, revision: null, fps: null,
  canSend: false, states: [], calls: [], errors: [],
} as const;
const FACTS = ['page', 'state', 'account', 'world', 'area', 'phase', 'prologueStep', 'revision', 'fps'] as const;
const time = (at: string) => new Date(at).toLocaleTimeString('en-GB');

function Panel({ onClose }: { onClose?: () => void }) {
  const now = useSnapshot();
  const [working, setWorking] = useState(false);
  const t = TEXT[now.language];
  const anify = window.__anify;
  const act = async (action: Promise<void> | undefined) => {
    setWorking(true);
    await action?.catch((error) => window.__anify?.report(error));
    setWorking(false);
  };

  return (
    <aside aria-label={t.title} className="dev-panel" data-testid="dev-panel">
      <header>
        <h2>{t.title}</h2>
        {working && <span role="status">{t.working}</span>}
        {onClose && <GlassButton data-testid="dev-panel-close" onClick={onClose} type="button">{t.close}</GlassButton>}
      </header>

      <h3>{t.jump}</h3>
      <div className="dev-panel-buttons">
        {now.states.map(({ id, title }) => (
          <GlassButton aria-pressed={id === now.state} data-testid={`dev-jump-${id}`} disabled={working} key={id} onClick={() => void act(anify?.jump(id))} type="button">{title[now.language]}</GlassButton>
        ))}
      </div>
      <div className="dev-panel-buttons">
        <GlassButton data-testid="dev-again" disabled={working || !now.state} onClick={() => void act(anify?.again())} type="button">{t.again}</GlassButton>
        <GlassButton data-testid="dev-reset" disabled={working} onClick={() => void act(anify?.reset())} type="button">{t.reset}</GlassButton>
        <GlassButton data-testid="dev-sign-in" disabled={working} onClick={() => void act(anify?.signIn())} type="button">{t.signIn}</GlassButton>
      </div>

      <h3>{t.send}</h3>
      {!now.canSend && <p>{t.cannotSend}</p>}
      <div className="dev-panel-buttons">
        {Object.entries(anify?.phrases ?? {}).map(([name, phrase]) => (
          <GlassButton data-testid={`dev-send-${name}`} disabled={!now.canSend} key={name} onClick={() => void anify?.send(name).catch(anify.report)} type="button">{phrase[now.language]}</GlassButton>
        ))}
      </div>

      <h3>{t.now}</h3>
      <dl>
        {FACTS.map((fact) => <div key={fact}><dt>{t[fact]}</dt><dd data-testid={`dev-${fact}`}>{now[fact] ?? t.none}</dd></div>)}
      </dl>

      <h3>{t.errors}</h3>
      <ol data-testid="dev-errors">
        {now.errors.length === 0 && <li>{t.none}</li>}
        {[...now.errors].reverse().map((error, index) => <li data-failed key={now.errors.length - index}>{time(error.at)} {error.name}<br />{error.detail}</li>)}
      </ol>

      <h3>{t.calls}</h3>
      <ol data-testid="dev-calls">
        {now.calls.length === 0 && <li>{t.none}</li>}
        {[...now.calls].reverse().map((call) => <li data-failed={call.ok ? undefined : true} key={call.n}>{time(call.at)} {call.name} · {call.ms} ms</li>)}
      </ol>
    </aside>
  );
}
