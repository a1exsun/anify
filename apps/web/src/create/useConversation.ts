import { useEffect, useRef, useState } from 'react';

import type { AgentTool } from './agent';
import { currentConnection, readConnections } from './connection';
import { converse, isUnfinished, NOTHING, said, turnsOf } from './converse';
import { NEW_CONVERSATION, readConversation, storeConversation, type Conversation } from './conversations';
import { failureOf, type FailureReason } from './failure';
import { connect } from './model';

/** So long after the last step the AI still goes on by itself. Later the player decides, because each request costs their money. */
const RECENT = 10 * 60_000;

const untilVisible = () => new Promise<void>((resolve) => {
  if (!document.hidden) return resolve();
  document.addEventListener('visibilitychange', () => resolve(), { once: true });
});

/** The conversation about one draft, which goes on by itself when the player soon comes back. `instructions` are missing until the draft is there.
 * The tools are taken when the AI begins to work, so what changes meanwhile must reach them through a ref. */
export function useConversation({ uid, draftId, instructions, tools }: { uid: string; draftId: string; instructions?: string; tools: Record<string, AgentTool> }) {
  const connection = currentConnection(readConnections(uid));
  const [conversation, setConversation] = useState<Conversation>();
  const [doing, setDoing] = useState(NOTHING);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<FailureReason | 'limit' | null>(null);
  const currentRef = useRef(NEW_CONVERSATION);
  const storedRef = useRef(Promise.resolve());
  const workRef = useRef<AbortController>(null);
  /** Whether this page has the conversation. Without it nothing is stored and nothing is asked of the AI. */
  const heldRef = useRef(false);
  /** Another page has the conversation. */
  const [elsewhere, setElsewhere] = useState(false);
  const [claim, setClaim] = useState({ steal: false });
  const isRecent = () => Date.now() - currentRef.current.changedAt < RECENT;

  function keep(change: Partial<Conversation>): Promise<void> {
    if (!heldRef.current) return storedRef.current;
    const next = currentRef.current = { ...currentRef.current, ...change, changedAt: Date.now() };
    setConversation(next);
    // One after the other. The conversation also goes on in a browser that stores nothing.
    return storedRef.current = storedRef.current.then(() => storeConversation(uid, draftId, next)).then(() => undefined, (error) => console.error('The conversation was not stored', error));
  }

  async function work() {
    const connection = currentConnection(readConnections(uid));
    if (!heldRef.current || workRef.current || !instructions || !connection) return;
    const mine = workRef.current = new AbortController();
    const { signal } = mine;
    // A phone cuts the requests of a page that is not on the screen.
    let wasHidden = document.hidden;
    const notice = () => { wasHidden = true; };
    document.addEventListener('visibilitychange', notice);
    setWorking(true);
    setFailure(null);
    await keep({ working: true });
    let reason: FailureReason | 'limit' | null;
    for (;;) {
      try {
        reason = await converse({ read: () => currentRef.current, keep, show: setDoing, model: await connect(connection), instructions, tools, signal });
      } catch (error) {
        reason = failureOf(error);
      }
      if (signal.aborted || !wasHidden || (reason !== 'cut' && reason !== 'unreachable')) break;
      await untilVisible();
      if (!isRecent()) break;
      wasHidden = false;
    }
    document.removeEventListener('visibilitychange', notice);
    if (workRef.current !== mine) return;
    leave();
    setFailure(reason);
    // Safari cuts the request of a page that reloads before the page can know that it closes, so after a cut the next one goes on.
    if (reason !== 'cut' && reason !== 'unreachable') void keep({ working: false });
    // Said at the very end.
    if (!reason && currentRef.current.waiting.length) void work();
  }

  function leave() {
    const { current } = workRef;
    workRef.current = null;
    current?.abort();
    setWorking(false);
    setDoing(NOTHING);
  }

  // Two pages with one conversation would pay for everything twice, so only the one with the lock reads and continues it.
  // The other waits until that one closes, or until the player takes the conversation over.
  useEffect(() => {
    const left = new AbortController();
    const { signal } = left;
    const closed = new Promise((resolve) => signal.addEventListener('abort', resolve));
    // The page before this one needs a moment to let go.
    const late = window.setTimeout(() => setElsewhere(true), 500);
    const hold = async () => {
      window.clearTimeout(late);
      const found = await readConversation(uid, draftId).catch((error) => console.error('The conversation could not be read', error));
      if (!signal.aborted) {
        heldRef.current = true;
        currentRef.current = found ?? NEW_CONVERSATION;
        setConversation(currentRef.current);
        setElsewhere(false);
      }
      await closed;
      await storedRef.current;
    };
    navigator.locks.request(`anify-create:${uid}:${draftId}`, claim.steal ? claim : { signal }, hold).catch(() => {
      if (signal.aborted) return;
      // The other page took it over, so this one waits again.
      heldRef.current = false;
      setConversation(undefined);
      setElsewhere(true);
      setClaim({ steal: false });
    });
    return () => {
      window.clearTimeout(late);
      heldRef.current = false;
      left.abort();
    };
  }, [uid, draftId, claim]);

  const ready = Boolean(conversation && instructions);
  useEffect(() => {
    if (!ready) return;
    if (currentRef.current.working && isRecent()) void work();
    // It is still marked as working, so it goes on when the player soon comes back.
    return leave;
  }, [ready]);

  return {
    turns: turnsOf(conversation ?? NEW_CONVERSATION, doing),
    connection, ready, working, failure, elsewhere,
    takeOver: () => setClaim({ steal: true }),
    unfinished: !working && Boolean(conversation && isUnfinished(conversation)),
    /** `detail` is for the AI alone. */
    say(text: string, detail?: string) {
      void keep({ waiting: [...currentRef.current.waiting, said(text, detail)] });
      void work();
    },
    goOn: () => void work(),
    stop() {
      leave();
      void keep({ working: false });
    },
    /** The draft stays. */
    startOver() {
      setFailure(null);
      void keep(NEW_CONVERSATION);
    },
  };
}

export type Talk = ReturnType<typeof useConversation>;
