import { CHARACTER_MODEL } from '@anify/module-contract/character-limits';
import { useEffect, useRef } from 'react';
import useSWR from 'swr';

import { useAppI18n } from '@/i18n/useAppI18n';
import { fetchFromServer } from '@/lib/fetchFromServer';

import { useCardWork, type Pending } from './card-work';
import { cardProblemsOf, ChangedElsewhere, clashesOf, fieldOf, limitOf, modelProblemsOf, saveChanges, valuesOf, withChanges, type Card, type CardFiles, type Changes, type Field } from './character';
import { characterTools, written } from './character-tools';
import { readConnections } from './connection';
import { readCard, refusalOf, writeCard } from './drafts';
import { pictureConnection } from './image';
import { drawPortrait, measurePortrait } from './portrait';

/** Long enough that a word is typed to its end, and that Studio does not refuse the saves, of which it takes about sixty a minute. */
const PAUSE = 1000;
/** How the issues of Studio about the 3D model begin. */
const MODEL_FILE = 'model.glb';

/** Studio does not take these files, so they are gone. */
class FilesRefused extends Error {
  readonly files: ReadonlySet<keyof CardFiles>;
  constructor(files: ReadonlySet<keyof CardFiles>) {
    super('refused');
    this.files = files;
  }
}

function reasonForAi(error: unknown): Error {
  const { error: code, issues = [] } = refusalOf(error);
  return new Error(code === 'character' ? `Nothing was saved, because:\n${issues.join('\n')}`
    : code === 'stale' || error instanceof ChangedElsewhere ? 'Nothing was saved, because somebody changes this card on another page right now. Try again.'
      : code === 'busy' ? 'Nothing was saved, because this account saved too often within a minute. Ask the player to go on in a minute.'
        : code === 'not_found' ? 'Nothing was saved, because the player deleted this card. Stop here.' : 'Nothing was saved, because Anify could not be reached. Try once more, then tell the player.');
}

const isEmpty = ({ changes, portrait, model }: Pick<Pending, 'changes' | keyof CardFiles>) => portrait === undefined && model === undefined && Object.keys(changes).length === 0;

/** The card of a character. What the player changes shows at once and is saved after a pause, one save after the other.
 * It stays here until Studio has it, so nothing gets lost when a save fails. */
export function useCharacter(uid: string, draftId: string) {
  const { t } = useAppI18n();
  const { data: card, error, mutate } = useSWR(['drafts', uid, draftId, 'character'], () => readCard(draftId));
  // Always read from it anew: the tools of the AI and a drawing keep the functions of the render in which they began.
  const work = useCardWork(uid, draftId);
  useEffect(() => { if (card) work.card = card; }, [card, work]);
  const pauseRef = useRef(0);

  /** Only in its turn. */
  async function save(changes: Changes, known: Changes[], files: CardFiles = {}): Promise<Card> {
    work.show({ saving: true });
    try {
      const store = { read: () => readCard(draftId), write: (...rest: [number, Card['character'], CardFiles?]) => writeCard(draftId, ...rest) };
      // Studio keeps no old picture, and one that was drawn is paid for. Without it the new one is saved all the same.
      const old = files.portrait ? work.card : undefined;
      const picture = old?.portrait && await fetchFromServer(old.portrait, { signal: AbortSignal.timeout(10_000) }).then((answer) => answer.ok ? answer.blob() : undefined).catch(() => undefined);
      const saved = work.card = await saveChanges(store, work.card ?? await store.read(), changes, known, files);
      if (files.portrait !== undefined) work.show({ previous: old && picture ? { picture, areas: valuesOf(old.character, ['figure', 'face']) } : undefined });
      // Whoever waits for the save opens a panel with this card.
      await mutate(saved, { revalidate: false });
      return saved;
    } finally {
      work.show({ saving: false });
    }
  }

  /** Saves what the player changed, and all at once what came together. Throws when that failed, which the page then says. False when Studio refused a field. */
  const flush = () => {
    window.clearTimeout(pauseRef.current);
    return work.inTurn(async () => {
      const lost = new Set<keyof CardFiles>();
      for (;;) {
        const { pending: { changes, before, tried = [], ...pending }, refused } = work.shown;
        const sent = Object.fromEntries(Object.entries(changes).filter(([field]) => !(field in refused)));
        // A new portrait goes together with its areas.
        const portrait = 'figure' in refused ? undefined : pending.portrait;
        const { model } = pending;
        if (isEmpty({ changes: sent, portrait, model })) {
          work.show({ failure: undefined });
          if (lost.size > 0) throw new FilesRefused(lost);
          return isEmpty(work.shown.pending);
        }
        try {
          const { character } = await save(sent, [before, ...tried], { portrait, model });
          work.show({ failure: undefined });
          // The player may have typed on meanwhile.
          const { pending } = work.shown;
          work.show({ pending: {
            changes: Object.fromEntries(Object.entries(pending.changes).filter(([field, value]) => !(field in sent) || sent[field] !== value)),
            before: { ...pending.before, ...valuesOf(character, Object.keys(sent)) },
            // Another file may have been chosen meanwhile.
            portrait: pending.portrait === portrait ? undefined : pending.portrait,
            model: pending.model === model ? undefined : pending.model,
          } });
        } catch (error) {
          if (error instanceof ChangedElsewhere) {
            work.card = error.card;
            await mutate(error.card, { revalidate: false });
            const fields = portrait !== undefined && error.fields.some((field) => field === 'face' || field === 'figure') ? [...error.fields, 'face', 'figure'] : error.fields;
            work.show({ refused: { ...work.shown.refused, ...Object.fromEntries(fields.map((field) => [field, 'elsewhere'])) } });
            continue;
          }
          const { error: code, issues = [] } = refusalOf(error);
          // What Studio does not take would only be refused again, and hold up everything else.
          if (portrait !== undefined && (code === 'too_large' || (code === 'character' && issues.some((issue) => cardProblemsOf([issue])[0] === 'portrait')))) {
            const { changes: { face, figure, ...rest }, portrait: _, ...others } = work.shown.pending;
            work.show({ pending: { ...others, changes: rest }, notice: t('create.character.portrait.refused') });
            lost.add('portrait');
            continue;
          }
          const aboutModel = code === 'character' ? issues.filter((issue) => fieldOf(issue) === MODEL_FILE) : [];
          if (model !== undefined && (code === 'too_large' || aboutModel.length > 0)) {
            work.show({ pending: { ...work.shown.pending, model: undefined }, modelProblems: code === 'too_large' ? ['large'] : modelProblemsOf(aboutModel) });
            lost.add('model');
            continue;
          }
          const wrong = code === 'character' ? issues.filter((issue) => fieldOf(issue) in sent) : [];
          if (wrong.length === 0) {
            if (code === undefined) work.show({ pending: { ...work.shown.pending, tried: [...tried, sent] } });
            work.show({ failure: code === 'stale' || code === 'busy' ? code : code === 'not_found' ? 'gone' : 'other' });
            throw error;
          }
          work.show({ refused: { ...work.shown.refused, ...Object.fromEntries(wrong.map((issue) => [fieldOf(issue), cardProblemsOf([issue])[0]])) } });
        }
      }
    });
  };

  function put(changes: Changes, files: CardFiles = {}) {
    const { pending, refused } = work.shown;
    work.show({
      refused: {
        ...Object.fromEntries(Object.entries(refused).filter(([field]) => !(field in changes))),
        ...Object.fromEntries(Object.entries(changes).filter(([field, value]) => typeof value === 'string' && value.length > (limitOf(field) ?? Infinity)).map(([field]) => [field, 'long' as const])),
      },
      pending: {
        ...pending, ...files,
        changes: { ...pending.changes, ...changes },
        before: { ...pending.before, ...valuesOf(work.card!.character, Object.keys(changes).filter((field) => !(field in pending.changes))) },
      },
    });
  }

  /** The player has read that something changed elsewhere, and wants their own. */
  function saveAgain() {
    const { pending, refused } = work.shown;
    const isMine = (field: string) => refused[field as Field] === 'elsewhere';
    work.show({
      refused: Object.fromEntries(Object.entries(refused).filter(([field]) => !isMine(field))),
      pending: { ...pending, before: { ...pending.before, ...valuesOf(work.card!.character, Object.keys(refused).filter(isMine)) } },
    });
    quietly(flush());
  }

  const quietly = (saved: Promise<unknown>) => { saved.catch(() => undefined); };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    work.isOpen = true;
    const leave = () => { if (document.hidden) quietly(flushRef.current()); };
    const online = () => quietly(flushRef.current());
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('online', online);
    // Something may be left from the last visit.
    if (!isEmpty(work.shown.pending)) quietly(flushRef.current());
    return () => {
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('online', online);
      quietly(flushRef.current());
      work.isOpen = false;
      // React closes and opens a page once more while it is developed.
      queueMicrotask(() => { if (!work.isOpen) work.show({ previous: undefined, notice: work.shown.drawing && work.shown.notice, modelProblems: undefined }); });
    };
  }, [work]);

  /** One drawing at a time. Only the player stops it, because it is paid for: it goes on and is saved when they leave the page. */
  function draw(description: string, forAi: boolean): Promise<string | undefined> {
    const connection = pictureConnection(readConnections(uid));
    if (!connection) return Promise.resolve(t('create.character.portrait.noConnection'));
    const stopper = new AbortController();
    const finish = async () => {
      const drawn = await drawPortrait({ connection, description, signal: stopper.signal }).catch(() => ({ failed: 'stopped' as const }));
      const words = 'failed' in drawn ? t(drawn.failed === 'stopped' ? 'create.character.portrait.stopped' : `create.portrait.${drawn.failed}`)
        : drawn.flaw ? t(`create.portrait.${drawn.flaw}`) : undefined;
      work.show({ notice: words });
      if ('failed' in drawn) return words;
      put({ figure: drawn.figure, face: drawn.face }, { portrait: drawn.picture });
      return flush().then(() => undefined, (error) => {
        if (!(error instanceof FilesRefused)) throw error;
        return error.files.has('portrait') ? t('create.character.portrait.refused') : undefined;
      });
    };
    const done = finish().finally(() => work.show({ drawing: undefined }));
    work.show({ drawing: { stopper, forAi, done }, notice: undefined });
    return done;
  }

  async function choose(file: Blob) {
    work.show({ notice: undefined });
    // Names and types of files can be wrong, and a picture of the wrong format would only be refused by Studio.
    const head = await file.slice(0, 12).text();
    const measured = head.startsWith('RIFF') && head.endsWith('WEBP') ? await measurePortrait(file).catch(() => ({ failed: 'webp' as const })) : { failed: 'webp' as const };
    if ('failed' in measured) return work.show({ notice: t(`create.character.chosen.${measured.failed}`) });
    if (measured.flaw) work.show({ notice: t(`create.character.chosen.${measured.flaw}`) });
    put({ figure: measured.figure, face: measured.face }, { portrait: file });
    quietly(flush());
  }

  async function chooseModel(file: File) {
    // Studio looks at the rest, but these two need no upload.
    const problem = file.size > CHARACTER_MODEL.bytes ? 'large' : await file.slice(0, 4).text() !== 'glTF' ? 'file' : undefined;
    work.show({ modelProblems: problem && [problem] });
    if (problem) return;
    put({}, { model: file });
    quietly(flush());
  }

  /** What the AI hears of the card, with the words that the player could not save yet. */
  function tell(card: Card): string {
    work.seen = card;
    work.unheard = false;
    return written({ ...card, character: withChanges(card.character, work.shown.pending.changes) });
  }

  /** For the AI, whose changes stand or fall at once: it can try again by itself. What somebody wrote since the AI last saw the card stays. */
  async function edit(changes: Changes): Promise<string> {
    // What the player just typed comes first. If that fails, the player hears of it.
    await flush().catch(() => undefined);
    return work.inTurn(async () => {
      const read = () => readCard(draftId).catch((error) => { throw reasonForAi(error); });
      const fields = Object.keys(changes);
      if (fields.length === 0) return tell(await read());
      const { seen } = work;
      work.card ??= await read();
      for (let isLate = false; ; isLate = true) {
        const { card, shown: { pending } } = work;
        const clashes: string[] = seen ? clashesOf(card.character, changes, valuesOf(seen.character, fields)) : card.version > 0 ? fields : [];
        const kept = fields.filter((field) => field in pending.changes || clashes.includes(field));
        const mine = Object.fromEntries(Object.entries(changes).filter(([field]) => !kept.includes(field)));
        const why = `${kept.join(', ')} changed since you last saw the card, so that stays as it is now, unless the player asks for something else.`;
        if (Object.keys(mine).length === 0) throw new Error(`Nothing was saved. ${why} ${tell(card)}`);
        try {
          const saved = await save(mine, [valuesOf(card.character, fields)]);
          const isNews = saved.version !== (seen?.version ?? 0) + 1;
          const told = tell(saved);
          return kept.length ? `The rest is saved. ${why} ${told}` : isNews ? told : JSON.stringify({ issues: saved.issues });
        } catch (error) {
          if (isLate || !(error instanceof ChangedElsewhere)) throw reasonForAi(error);
          work.card = error.card;
        }
      }
    });
  }

  const tools = characterTools({
    edit,
    async draw(description, signal) {
      // The AI may ask again after the player left and came back, or for its own while the player has one drawn.
      if (work.unheard) return `The portrait that you asked for before is on the card. Nothing was drawn now. ${await edit({})}`;
      const { drawing, pending } = work.shown;
      const unsaved = 'The portrait is drawn, but it could not be saved yet. The player sees a button for that. Do not draw it again.';
      if (!drawing && pending.portrait) throw new Error(unsaved);
      const failed = await (drawing?.done ?? draw(description, true)).catch(() => { throw new Error(unsaved); });
      if (failed) throw new Error(`There is no new portrait. This is what it says to the player: ${failed}`);
      if (signal?.aborted) {
        work.unheard = true;
        return '';
      }
      return `${drawing ? 'Another drawing was already going on, so only that one was made. ' : ''}${await edit({})}`;
    },
  });

  // The areas belong to the new portrait, which is not on the screen before it is saved.
  const { pending, refused, saving, drawing, notice, previous } = work.shown;
  const failure = work.shown.failure ?? (Object.values(refused).includes('elsewhere') ? 'elsewhere' as const : undefined);
  const { face, figure, ...texts } = pending.changes;
  const shown = card && withChanges(card.character, pending.portrait === undefined ? pending.changes : texts);

  return {
    card, error, reload: () => void mutate(),
    /** With what the player changed and Studio does not have yet. */
    character: shown,
    refused, saving, failure, drawing: Boolean(drawing), notice, tools,
    /** Something would be lost with the page. */
    isUnsaved: Boolean(drawing) || !isEmpty(pending),
    change(changes: Changes) {
      put(changes);
      window.clearTimeout(pauseRef.current);
      pauseRef.current = window.setTimeout(() => quietly(flushRef.current()), PAUSE);
    },
    flush, saveAgain,
    draw: (description: string) => { if (!work.shown.drawing) quietly(draw(description, false)); },
    stopDrawing: () => work.shown.drawing?.stopper.abort(),
    /** Together with the AI, but not a drawing that the player began. */
    stopAi: () => { if (work.shown.drawing?.forAi) work.shown.drawing.stopper.abort(); },
    choose: (file: Blob) => void choose(file),
    /** Gives the portrait before this one back, which then can be exchanged again. */
    exchangePortrait: previous && (() => {
      work.show({ notice: undefined });
      put(previous.areas, { portrait: previous.picture });
      quietly(flush());
    }),
    deletePortrait() {
      if (!window.confirm(t('create.character.portrait.deleteConfirm'))) return;
      work.show({ notice: undefined });
      put({ figure: null, face: null }, { portrait: null });
      quietly(flush());
    },
    /** What is wrong with the 3D model that was chosen last. */
    modelProblems: work.shown.modelProblems,
    /** The 3D model that Studio does not have yet. */
    newModel: pending.model,
    chooseModel: (file: File) => void chooseModel(file),
    deleteModel() {
      if (!window.confirm(t('create.character.model.deleteConfirm'))) return;
      work.show({ modelProblems: undefined });
      put({}, { model: null });
      quietly(flush());
    },
    /** The card for the next message to the AI, when it has not seen this version. */
    news(): string | undefined {
      const { card } = work;
      const isNews = card && card.version > 0 && card.version !== work.seen?.version;
      if (card && !isNews) work.seen = card;
      return isNews ? `The card is now: ${tell(card)}` : undefined;
    },
  };
}

export type CharacterCard = ReturnType<typeof useCharacter>;
