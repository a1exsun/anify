import { ApiRequestError } from '../lib/api-error.ts';

export type AdventureEntryErrorCode = 'busy' | 'turnRunning' | 'leaveFirst' | 'outOfSync' | 'invalidCompanion' | 'companionLimit' | 'unavailable' | 'worldChanged'
  | 'shellBusy' | 'bookmarkChanged' | 'sessionChanged' | 'mediaNotReady' | 'mediaMissing' | 'mediaUnavailable';

export class AdventureEntryError extends Error {
  readonly code: AdventureEntryErrorCode;

  constructor(code: AdventureEntryErrorCode) {
    super(code);
    this.name = 'AdventureEntryError';
    this.code = code;
  }
}

export interface MutationStatus {
  signature: string | null;
  busy: boolean;
  error: unknown;
}

/** A 4xx was refused before it changed anything; any other failure may already be committed. */
function wasRefused(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status >= 400 && error.status < 500 && error.status !== 408;
}

/**
 * Runs one Engine mutation at a time. Repeating the running mutation joins it, and retrying
 * one with an unknown outcome reuses its key, so Engine replays it instead of running it twice.
 * A success settles only its own attempt; it says nothing about a lost one in another save or account.
 * A caller that reads the resulting state itself reports those reads through `beginRead`.
 */
export function createMutationGate(
  createKey: () => string,
  onStatus: (status: MutationStatus) => void = () => undefined,
) {
  /** One object per attempt, so a later attempt with the same key can be told apart. */
  const attempts = new Map<string, { key: string }>();
  let running: { signature: string; promise: Promise<unknown> } | null = null;

  function run<T>(
    signature: string,
    post: (idempotencyKey: string) => Promise<T>,
    settle: (result: T) => void | Promise<void>,
  ): Promise<T> {
    if (running) {
      return running.signature === signature
        ? running.promise as Promise<T>
        : Promise.reject(new AdventureEntryError('busy'));
    }

    const execute = async (): Promise<T> => {
      const key = attempts.get(signature)?.key ?? createKey();
      attempts.set(signature, { key });
      try {
        const result = await post(key).catch((error: unknown) => {
          if (wasRefused(error)) attempts.delete(signature);
          throw error;
        });
        await settle(result);
        attempts.delete(signature);
        running = null;
        onStatus({ signature, busy: false, error: null });
        return result;
      } catch (error) {
        if (error instanceof AdventureEntryError) attempts.delete(signature);
        running = null;
        onStatus({ signature, busy: false, error });
        throw error;
      }
    };
    onStatus({ signature, busy: true, error: null });
    const promise = execute();
    running = { signature, promise };
    return promise;
  }

  /**
   * Call before reading the state that mutations whose signature starts with `scope` change, and call the
   * result once the read succeeded. It settles the attempts that had already failed when the read began, so
   * repeating one is a new decision. An attempt made since then may be missing from the read and keeps its key.
   */
  run.beginRead = (scope: string): (() => void) => {
    const failed = [...attempts].filter(([signature]) => signature.startsWith(scope) && signature !== running?.signature);
    return () => {
      for (const [signature, attempt] of failed) {
        if (attempts.get(signature) === attempt) attempts.delete(signature);
      }
    };
  };

  return run;
}
