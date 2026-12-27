import { useEffect, useRef, useState } from 'react';

import { currentConnection, readConnections } from './connection';
import { converse, isUnfinished, said, turnsOf, type Doing } from './converse';
import { NEW_CONVERSATION, readConversation, storeConversation, type Conversation } from './conversations';
import { failureOf, type FailureReason } from './failure';
import { connect } from './model';

const IDLE: Doing = { text: '', steps: [] };

const untilVisible = () => new Promise<void>((resolve) => {
  if (!document.hidden) return resolve();
  document.addEventListener('visibilitychange', () => resolve(), { once: true });
});

/** The conversation about one draft, which goes on by itself when the player comes back. `guide` is missing until the draft is there. */
export function useConversation({ uid, draftId, guide, run }: { uid: string; draftId: string; guide?: string; run: Parameters<typeof converse>[0]['run'] }) {
  const [conversation, setConversation] = useState<Conversation>();
  const [doing, setDoing] = useState(IDLE);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<FailureReason | 'limit' | null>(null);
  const currentRef = useRef(NEW_CONVERSATION);
  const storedRef = useRef(Promise.resolve());
  const workRef = useRef<AbortController>(null);

  function keep(change: Partial<Conversation>): Promise<void> {
    const next = currentRef.current = { ...currentRef.current, ...change };
    setConversation(next);
    // One after the other. The conversation also goes on in a browser that stores nothing.
    return storedRef.current = storedRef.current.then(() => storeConversation(uid, draftId, next)).then(() => undefined, (error) => console.error('The conversation was not stored', error));
  }

  async function work() {
    const connection = currentConnection(readConnections(uid));
    if (workRef.current || !guide || !connection) return;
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
        reason = await converse({ read: () => currentRef.current, keep, show: setDoing, run, model: await connect(connection), guide, signal });
      } catch (error) {
        reason = failureOf(error);
      }
      if (signal.aborted || !wasHidden || (reason !== 'cut' && reason !== 'unreachable')) break;
      await untilVisible();
      wasHidden = false;
    }
    document.removeEventListener('visibilitychange', notice);
    if (workRef.current !== mine) return;
    leave();
    setFailure(reason);
    void keep({ working: false });
    // Said at the very end.
    if (!reason && currentRef.current.waiting.length) void work();
  }

  function leave() {
    const { current } = workRef;
    workRef.current = null;
    current?.abort();
    setWorking(false);
    setDoing(IDLE);
  }

  useEffect(() => {
    let left = false;
    void readConversation(uid, draftId).catch((error) => console.error('The conversation could not be read', error)).then((found) => {
      if (left) return;
      currentRef.current = found ?? NEW_CONVERSATION;
      setConversation(currentRef.current);
    });
    return () => { left = true; };
  }, [uid, draftId]);

  const ready = Boolean(conversation && guide);
  useEffect(() => {
    if (!ready) return;
    if (currentRef.current.working) void work();
    // It is still marked as working, so it goes on when the player comes back.
    return leave;
  }, [ready]);

  return {
    turns: turnsOf(conversation ?? NEW_CONVERSATION, doing),
    ready, working, failure,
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
    /** The room stays. */
    startOver() {
      setFailure(null);
      void keep(NEW_CONVERSATION);
    },
  };
}
