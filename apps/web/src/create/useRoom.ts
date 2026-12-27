import { useLayoutEffect, useRef, useState } from 'react';

import { readRoomMessage, type RoomMessage } from './room';

/** How long code may run, in seconds. Only those count in which the page is on the screen, because a phone pauses the others. */
const PATIENCE = 40;

type Result = Extract<RoomMessage, { type: 'result' }>;
interface Run { id: string; code: string; sent: boolean; clock?: number; finish: (result: Result | Error) => void }

/** The page of the room in its frame, which lives at another origin and runs the code of the AI. */
export function useRoom() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(false);
  const runRef = useRef<Run>(null);
  /** A new key makes a new frame. */
  const [frame, setFrame] = useState(0);
  const [room, setRoom] = useState<{ built: boolean; issues: string[] }>();

  function deliver() {
    const run = runRef.current;
    if (!run || run.sent || !readyRef.current) return;
    run.sent = true;
    let left = PATIENCE;
    run.clock = window.setInterval(() => {
      if (document.hidden || (left -= 1) > 0) return;
      readyRef.current = false;
      setFrame((current) => current + 1);
      run.finish(new Error(`The code did not end within ${PATIENCE} seconds, most likely because of an endless loop. The room is again as it was after the last run that ended.`));
    }, 1000);
    // The frame has no origin that could be named.
    frameRef.current!.contentWindow!.postMessage({ type: 'anify.draft.run', id: run.id, code: run.code }, '*');
  }

  // Before paint, so that the frame can not speak unheard.
  useLayoutEffect(() => {
    const listen = ({ source, data }: MessageEvent) => {
      if (!source || source !== frameRef.current?.contentWindow) return;
      const message = readRoomMessage(data);
      if (message?.type === 'ready') {
        readyRef.current = true;
        setRoom({ built: message.built, issues: message.issues });
        deliver();
      } else if (message && message.id === runRef.current?.id) {
        setRoom((current) => ({ built: current?.built || message.ok, issues: message.issues }));
        runRef.current.finish(message);
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  /** Runs code in the room and gives what the AI learns from it. Code that has begun can not be stopped, but nobody waits for it after the signal. */
  const run = (code: string, signal?: AbortSignal) => new Promise<Result>((resolve, reject) => {
    const stop = () => runRef.current?.finish(new Error('The player stopped this.'));
    runRef.current = {
      id: crypto.randomUUID(), code, sent: false,
      finish(result) {
        window.clearInterval(this.clock);
        signal?.removeEventListener('abort', stop);
        runRef.current = null;
        if (result instanceof Error) reject(result);
        else resolve(result);
      },
    };
    signal?.addEventListener('abort', stop);
    deliver();
  });

  return { frameRef, frame, room, run };
}
