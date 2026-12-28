import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';

import { useAppI18n } from '@/i18n/useAppI18n';

import { cardProblemsOf, fieldOf, saveChanges, withChanges, type Card, type CardProblem, type Changes, type Field } from './character';
import { characterTools, written } from './character-tools';
import { readConnections } from './connection';
import { readCard, refusalOf, writeCard } from './drafts';
import { pictureConnection } from './image';
import { drawPortrait, measurePortrait } from './portrait';

/** Long enough that a word is typed to its end, and that Studio does not refuse the saves, of which it takes about sixty a minute. */
const PAUSE = 1000;

interface Pending { changes: Changes; portrait?: Blob | null }

/** Studio does not take the picture, so it is gone. */
class PortraitRefused extends Error {}

const isEmpty = ({ changes, portrait }: Pending) => portrait === undefined && Object.keys(changes).length === 0;

/** The card of a character. What the player changes shows at once and is saved after a pause, one save after the other.
 * It stays here until Studio has it, so nothing gets lost when a save fails. */
export function useCharacter(uid: string, draftId: string) {
  const { t } = useAppI18n();
  const { data: card, error, mutate } = useSWR(['drafts', uid, draftId, 'character'], () => readCard(draftId));
  const cardRef = useRef<Card>(undefined);
  useEffect(() => { cardRef.current = card; }, [card]);

  // Refs beside the states, because the tools of the AI keep the functions of the render in which it began to work.
  const pendingRef = useRef<Pending>({ changes: {} });
  const refusedRef = useRef<Partial<Record<Field, CardProblem>>>({});
  const [pending, setPending] = useState(pendingRef.current);
  /** What Studio does not take, by field. It is not sent again until the player changes it. */
  const [refused, setRefused] = useState(refusedRef.current);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<'stale' | 'busy' | 'gone' | 'other'>();
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pauseRef = useRef(0);
  /** The version that the AI has seen. */
  const seenRef = useRef<number>(undefined);

  const drawingRef = useRef<AbortController>(null);
  const [drawing, setDrawing] = useState(false);
  /** Why there is no new portrait, or what is wrong with it, in words for the player. */
  const [notice, setNotice] = useState<string>();

  function keepPending(next: Pending) { setPending(pendingRef.current = next); }
  function keepRefused(next: Partial<Record<Field, CardProblem>>) { setRefused(refusedRef.current = next); }

  function queue<Result>(work: () => Promise<Result>): Promise<Result> {
    const done = queueRef.current.then(work);
    queueRef.current = done.catch(() => undefined);
    return done;
  }

  /** Only inside the queue. */
  async function save(changes: Changes, portrait?: Blob | null): Promise<Card> {
    setSaving(true);
    try {
      const store = { read: () => readCard(draftId), write: (...rest: [number, Card['character'], (Blob | null)?]) => writeCard(draftId, ...rest) };
      const saved = cardRef.current = await saveChanges(store, cardRef.current ?? await store.read(), changes, portrait);
      // Whoever waits for the save opens a panel with this card.
      await mutate(saved, { revalidate: false });
      return saved;
    } finally {
      setSaving(false);
    }
  }

  /** Saves what the player changed, and all at once what came together. Throws when that failed, which the page then says. False when Studio refused a field. */
  const flush = () => {
    window.clearTimeout(pauseRef.current);
    return queue(async () => {
      let isRefused = false;
      for (;;) {
        const { portrait, changes } = pendingRef.current;
        const sent = Object.fromEntries(Object.entries(changes).filter(([field]) => !(field in refusedRef.current)));
        if (isEmpty({ changes: sent, portrait })) {
          setFailure(undefined);
          if (isRefused) throw new PortraitRefused();
          return isEmpty(pendingRef.current);
        }
        try {
          await save(sent, portrait);
          setFailure(undefined);
          // The player may have typed on meanwhile.
          const { current } = pendingRef;
          keepPending({
            changes: Object.fromEntries(Object.entries(current.changes).filter(([field, value]) => !(field in sent) || sent[field] !== value)),
            portrait: current.portrait === portrait ? undefined : current.portrait,
          });
        } catch (error) {
          const { error: code, issues = [] } = refusalOf(error);
          if (code === 'too_large' || (code === 'character' && issues.some((issue) => cardProblemsOf([issue])[0] === 'portrait'))) {
            // It would only be refused again, and hold up everything else.
            const { face, figure, ...rest } = pendingRef.current.changes;
            keepPending({ changes: rest });
            setNotice(t('create.character.portrait.refused'));
            isRefused = true;
            continue;
          }
          const wrong = code === 'character' ? issues.filter((issue) => fieldOf(issue) in sent) : [];
          if (wrong.length === 0) {
            setFailure(code === 'stale' || code === 'busy' ? code : code === 'not_found' ? 'gone' : 'other');
            throw error;
          }
          keepRefused({ ...refusedRef.current, ...Object.fromEntries(wrong.map((issue) => [fieldOf(issue), cardProblemsOf([issue])[0]])) });
        }
      }
    });
  };

  function put(changes: Changes, portrait: Blob | null | undefined) {
    keepRefused(Object.fromEntries(Object.entries(refusedRef.current).filter(([field]) => !(field in changes))));
    keepPending({ changes: { ...pendingRef.current.changes, ...changes }, portrait: portrait === undefined ? pendingRef.current.portrait : portrait });
  }

  const quietly = (saved: Promise<unknown>) => { saved.catch(() => undefined); };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const leave = () => { if (document.hidden) quietly(flushRef.current()); };
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      quietly(flushRef.current());
    };
  }, []);

  /** One drawing at a time, which goes on when the player leaves the page, because it is paid for. Gives why there is no portrait. */
  async function draw(description: string, signal?: AbortSignal): Promise<string | undefined> {
    if (drawingRef.current) return t('create.character.portrait.busy');
    const connection = pictureConnection(readConnections(uid));
    if (!connection) return t('create.character.portrait.noConnection');
    const mine = drawingRef.current = new AbortController();
    const stop = () => mine.abort(signal!.reason);
    signal?.addEventListener('abort', stop);
    setDrawing(true);
    setNotice(undefined);
    try {
      const drawn = await drawPortrait({ connection, description, signal: mine.signal });
      const words = 'failed' in drawn ? t(`create.portrait.${drawn.failed}`) : drawn.flaw ? t(`create.portrait.${drawn.flaw}`) : undefined;
      setNotice(words);
      if ('failed' in drawn) return words;
      put({ figure: drawn.figure, face: drawn.face }, drawn.picture);
      await flush();
    } catch (error) {
      if (error instanceof PortraitRefused) return t('create.character.portrait.refused');
      if (signal?.aborted || !mine.signal.aborted) throw error;
      return t('create.character.portrait.stopped');
    } finally {
      signal?.removeEventListener('abort', stop);
      drawingRef.current = null;
      setDrawing(false);
    }
  }

  async function choose(file: Blob) {
    setNotice(undefined);
    // Names and types of files can be wrong, and a picture of the wrong format would only be refused by Studio.
    const head = await file.slice(0, 12).text();
    const measured = head.startsWith('RIFF') && head.endsWith('WEBP') ? await measurePortrait(file).catch(() => ({ failed: 'webp' as const })) : { failed: 'webp' as const };
    if ('failed' in measured) return setNotice(t(`create.character.chosen.${measured.failed}`));
    if (measured.flaw) setNotice(t(`create.character.chosen.${measured.flaw}`));
    put({ figure: measured.figure, face: measured.face }, file);
    quietly(flush());
  }

  /** For the AI, whose changes stand or fall at once: it can try again by itself. */
  async function edit(changes: Changes): Promise<string> {
    // What the player just typed comes first. If that fails, the player hears of it.
    await flush().catch(() => undefined);
    return queue(async () => {
      const isLook = Object.keys(changes).length === 0;
      const { current: seen } = seenRef;
      let saved: Card;
      try {
        saved = isLook ? await readCard(draftId) : await save(changes);
      } catch (error) {
        const { error: code, issues = [] } = refusalOf(error);
        throw new Error(code === 'character' ? `Nothing was saved, because:\n${issues.join('\n')}`
          : code === 'stale' ? 'Nothing was saved, because somebody changes this card on another page right now. Try again.'
            : code === 'busy' ? 'Nothing was saved, because this account saved too often within a minute. Ask the player to go on in a minute.'
              : code === 'not_found' ? 'Nothing was saved, because the player deleted this card. Stop here.' : 'Nothing was saved, because Anify could not be reached. Try once more, then tell the player.');
      }
      seenRef.current = saved.version;
      return !isLook && saved.version === seen! + 1 ? JSON.stringify({ issues: saved.issues }) : written(saved);
    });
  }

  const tools = characterTools({
    edit,
    async draw(description, signal) {
      const failed = await draw(description, signal).catch((error) => {
        if (signal?.aborted) throw error;
        // The picture waits here for the button of the player.
        throw new Error('The portrait is drawn, but it could not be saved yet. The player sees a button for that. Do not draw it again.');
      });
      if (failed) throw new Error(`There is no new portrait. This is what it says to the player: ${failed}`);
      return edit({});
    },
  });

  // The areas belong to the new portrait, which is not on the screen before it is saved.
  const { face, figure, ...texts } = pending.changes;
  const shown = card && withChanges(card.character, pending.portrait === undefined ? pending.changes : texts);

  return {
    card, error, reload: () => void mutate(),
    /** With what the player changed and Studio does not have yet. */
    character: shown,
    refused, saving, failure, drawing, notice, tools,
    /** Something would be lost with the page. */
    isUnsaved: drawing || !isEmpty(pending),
    change(changes: Changes) {
      put(changes, undefined);
      window.clearTimeout(pauseRef.current);
      pauseRef.current = window.setTimeout(() => quietly(flushRef.current()), PAUSE);
    },
    flush,
    draw: (description: string) => { draw(description).then((failed) => { if (failed) setNotice(failed); }, () => undefined); },
    stopDrawing: () => drawingRef.current?.abort(),
    choose: (file: Blob) => void choose(file),
    deletePortrait() {
      setNotice(undefined);
      put({ figure: null, face: null }, null);
      quietly(flush());
    },
    /** The card for the next message to the AI, when it has not seen this version. */
    news(): string | undefined {
      const { current } = cardRef;
      if (!current?.version || current.version === seenRef.current) return undefined;
      seenRef.current = current.version;
      return `The card is now: ${written(current)}`;
    },
  };
}

export type CharacterCard = ReturnType<typeof useCharacter>;
