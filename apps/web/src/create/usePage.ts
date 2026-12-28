import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { countdown } from './countdown';
import { readPageMessage, type PageMessage, type PhotoFailure, type RunResult } from './page';

/** How long an answer may take, in seconds. `open` is for the page itself. */
const PATIENCE = { open: 30, run: 40, photos: 60 };

type Answer = Exclude<PageMessage, { type: 'ready' }>;
type Question = { type: 'run'; code: string } | { type: 'photos'; files: File[] };
interface Task { id: string; content: Question; sent: boolean; stopClock?: () => void; finish: (answer: Answer | Error) => void }

/** The page of the draft in its frame, which lives at another origin and runs the code of the AI. */
export function usePage(link?: string) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(false);
  const taskRef = useRef<Task>(null);
  const lastRef = useRef<Promise<unknown>>(Promise.resolve());
  /** A new key makes a new frame. */
  const [frame, setFrame] = useState(0);
  /** The page did not open in time. It may still do so later. */
  const [unopened, setUnopened] = useState(false);
  const unopenedRef = useRef(false);
  const [page, setPage] = useState<{ built: boolean; issues: string[]; trial: boolean }>();

  const note = (late: boolean) => setUnopened(unopenedRef.current = late);

  function reopen() {
    readyRef.current = false;
    note(false);
    setFrame((current) => current + 1);
  }

  useEffect(() => {
    if (!link) return;
    return countdown(PATIENCE.open, () => {
      if (readyRef.current) return;
      note(true);
      // A run waits on: whoever talks with the AI stops it, so that the AI does not look for a mistake in its code.
      if (taskRef.current?.content.type === 'photos') taskRef.current.finish(new Error('The page did not open.'));
    });
  }, [link, frame]);

  function deliver() {
    const task = taskRef.current;
    if (!task || task.sent || !readyRef.current) return;
    task.sent = true;
    const { type, ...content } = task.content;
    task.stopClock = countdown(PATIENCE[type], () => {
      reopen();
      task.finish(new Error(`The code did not end within ${PATIENCE[type]} seconds, most likely because of an endless loop. Everything is again as it was after the last run that ended.`));
    });
    // The frame has no origin that could be named.
    frameRef.current!.contentWindow!.postMessage({ type: `anify.draft.${type}`, id: task.id, ...content }, '*');
  }

  // Before paint, so that the frame can not speak unheard.
  useLayoutEffect(() => {
    const listen = ({ source, data }: MessageEvent) => {
      if (!source || source !== frameRef.current?.contentWindow) return;
      const message = readPageMessage(data);
      if (!message) return;
      const { issues, trial } = message;
      if (message.type === 'ready') {
        readyRef.current = true;
        note(false);
        setPage({ built: message.built, issues, trial });
        deliver();
      } else if (message.id === taskRef.current?.id) {
        const changed = message.type === 'result' ? message.ok : !message.error;
        setPage((current) => ({ built: current?.built || changed, issues, trial }));
        taskRef.current.finish(message);
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  /** Asks the page, one after the other, so that each answer gets its whole time. */
  function ask(content: Question, signal?: AbortSignal): Promise<Answer> {
    const answer = lastRef.current.then(() => new Promise<Answer>((resolve, reject) => {
      const stop = () => taskRef.current?.finish(new Error('The player stopped this.'));
      taskRef.current = {
        id: crypto.randomUUID(), content, sent: false,
        finish(result) {
          this.stopClock?.();
          signal?.removeEventListener('abort', stop);
          taskRef.current = null;
          if (result instanceof Error) reject(result);
          else resolve(result);
        },
      };
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop);
      if (unopenedRef.current) reopen();
      else deliver();
    }));
    lastRef.current = answer.catch(() => undefined);
    return answer;
  }

  /** Runs code in the draft and gives what the AI learns from it. Code that has begun can not be stopped, but nobody waits for it after the signal. */
  const run = async (code: string, signal?: AbortSignal) => await ask({ type: 'run', code }, signal) as RunResult;

  /** Puts photos of the player into the draft, all or none. */
  async function addPhotos(files: File[]): Promise<{ paths: string[]; error?: PhotoFailure }> {
    const answer = await ask({ type: 'photos', files }).catch(() => undefined);
    return answer?.type === 'added' ? answer : { paths: [], error: 'not_saved' };
  }

  return { frameRef, frame, page, unopened, reopen, run, addPhotos };
}
