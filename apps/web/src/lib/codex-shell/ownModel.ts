import { collectReply, reasonOf, type CollectedReply } from '@/create/agent';
import { currentConnection, playsWithOwnModel, readConnections } from '@/create/connection';
import type { FailureReason } from '@/create/failure';

import { answerModelQuestion, getModelQuestion } from './client';
import { answerOf, callIdOf, requestOf } from './question';

/** Safari cuts the requests of a page that reloads before the page can know that it closes. Within this time it is gone, and the next one asks again. */
const CLOSING_MS = 3000;

const untilVisible = (signal: AbortSignal) => new Promise<void>((resolve) => {
  if (!document.hidden) return resolve();
  const heard = () => {
    document.removeEventListener('visibilitychange', heard);
    signal.removeEventListener('abort', heard);
    resolve();
  };
  document.addEventListener('visibilitychange', heard);
  signal.addEventListener('abort', heard);
});

/** Answers what one run asks the model of the player. The key goes only to the service, and what the service says about a failure stays here. */
export function createOwnModel({ runId, uid, onText }: {
  runId: string;
  uid: string;
  /** A piece of the answer. Each attempt begins the text anew. */
  onText: (delta: string, attempt: string) => void;
}) {
  const asking = new Set<string>();
  const earlier = new Map<string, CollectedReply>();
  let stopped = new AbortController();
  let failure: FailureReason | undefined;

  /** False when the phone cut the request in the background, so that it has to be sent again. */
  async function answer(callId: string, signal: AbortSignal): Promise<boolean> {
    // The run may come from another device. Reading its question would tell Shell that this one answers.
    if (!playsWithOwnModel(uid)) return true;
    const connection = currentConnection(readConnections(uid))!;
    const question = await getModelQuestion(runId, callId, signal);
    if (!question) return true;
    let wasHidden = document.hidden;
    const notice = () => { wasHidden = true; };
    document.addEventListener('visibilitychange', notice);
    let reply: CollectedReply | undefined;
    try {
      // The code for the services is large, so only who needs it loads it.
      const { connect } = await import('@/create/model');
      const ask = await connect(connection);
      const pieces = collectReply(await ask({ ...requestOf(question, earlier), signal }));
      const attempt = crypto.randomUUID();
      for (;;) {
        const { done, value } = await pieces.next();
        if (done) {
          reply = value;
          break;
        }
        // Without tools Codex asks for a summary of the conversation, which is not for the player.
        if (value.type === 'text' && question.tools.length > 0 && !signal.aborted) onText(value.text, attempt);
      }
    } catch (error) {
      if (signal.aborted) return true;
      const reason = reasonOf(error);
      if (reason === 'cut' || reason === 'unreachable') {
        if (wasHidden) return false;
        await new Promise((resolve) => setTimeout(resolve, CLOSING_MS));
        if (signal.aborted) return true;
      }
      failure = reason;
    } finally {
      document.removeEventListener('visibilitychange', notice);
    }
    // Before it is confirmed, because the next question can come first.
    const id = callIdOf(callId, 0);
    if (reply?.calls.length) earlier.set(id, reply);
    if (!await answerModelQuestion(runId, callId, reply ? answerOf(reply) : { failed: true }, signal)) earlier.delete(id);
    return true;
  }

  /** Of several pages that follow the run only one asks. When it closes, the next one does. */
  async function begin(callId: string, signal: AbortSignal): Promise<void> {
    asking.add(callId);
    try {
      while (!await navigator.locks.request(`anify-model:${runId}:${callId}`, { signal }, () => answer(callId, signal))) await untilVisible(signal);
    } finally {
      asking.delete(callId);
    }
  }

  return {
    async ask(callId: string): Promise<void> {
      const { signal } = stopped;
      try {
        // Shell repeats a question to a page that connects again, and gives the run up unless somebody reads it.
        await (asking.has(callId) ? getModelQuestion(runId, callId, signal) : begin(callId, signal));
      } catch (error) {
        if (!signal.aborted) throw error;
      }
    },
    /** Ends the requests to the service at once. */
    stop() {
      stopped.abort();
      stopped = new AbortController();
    },
    /** Why the service gave no answer, for this page alone. */
    failure: () => failure,
  };
}
