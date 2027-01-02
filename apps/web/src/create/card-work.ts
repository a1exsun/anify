import { useSyncExternalStore } from 'react';

import type { Card, CardFiles, CardProblem, Changes, Field, ModelProblem } from './character';

export interface Pending extends CardFiles {
  changes: Changes;
  /** What those fields were when the change began. */
  before: Changes;
  /** All that was sent without an answer, so that Studio may have any of it. */
  tried?: Changes[];
}

interface Drawing {
  stopper: AbortController;
  forAi: boolean;
  /** Why there is no portrait, in words for the player, or nothing when it is saved. Fails when it is drawn but not saved. */
  done: Promise<string | undefined>;
}

/** What the page shows of the work on a card. */
interface Shown {
  pending: Pending;
  /** What is too long, what Studio does not take or somebody else changed too, by field. It is not sent again until the player changes it or says so. */
  refused: Partial<Record<Field, CardProblem | 'elsewhere' | 'long'>>;
  saving: boolean;
  failure?: 'stale' | 'busy' | 'gone' | 'other';
  drawing?: Drawing;
  /** The portrait before the last one, while the player stays on the page. */
  previous?: { picture: Blob; areas: Changes };
  /** Why there is no new portrait, or what is wrong with it, in words for the player. */
  notice?: string;
  /** What is wrong with the 3D model that the player chose last. It was not saved. */
  modelProblems?: ModelProblem[];
}

/** The work on one card. It belongs to no page, because a drawing is paid for and goes on when the player leaves and comes back. */
function createWork() {
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();
  return {
    shown: { pending: { changes: {}, before: {} }, refused: {}, saving: false } as Shown,
    /** As Studio last gave it. */
    card: undefined as Card | undefined,
    /** The card as the AI last saw it. */
    seen: undefined as Card | undefined,
    /** Whether a page shows it. */
    isOpen: false,
    /** The AI had a portrait drawn, and was stopped before it heard that it is there. */
    unheard: false,
    show(change: Partial<Shown>) {
      this.shown = { ...this.shown, ...change };
      for (const listener of listeners) listener();
    },
    /** One after the other. */
    inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
      const done = queue.then(work);
      queue = done.catch(() => undefined);
      return done;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
type Work = ReturnType<typeof createWork>;

const works = new Map<string, Work>();

export function useCardWork(uid: string, draftId: string): Work {
  const key = `${uid} ${draftId}`;
  const work = works.get(key) ?? createWork();
  works.set(key, work);
  useSyncExternalStore(work.subscribe, () => work.shown);
  return work;
}
