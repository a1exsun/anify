import type { DraftCharacter, ListedCharacter } from '@anify/module-contract/character';
import { useCallback, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';

import { useAuth } from '@/contexts/AuthContext';
import { useWorld } from '@/contexts/WorldContext';
import { useDrafts } from '@/create/drafts';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { ApiRequestError, describeApiError } from '@/lib/api-error';
import { cardContact, defaultContact, draftKey, draftOf, listContacts, personContact, type Contact } from '@/lib/contacts';
import { fetchFromServer } from '@/lib/fetchFromServer';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';
import { useCharacterStore } from '@/stores/characterStore';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';

const NOBODY: never[] = [];

/** `data` stays undefined when the list could not be read, which says nothing about anybody. */
export function usePublishedCharacters(enabled: boolean) {
  const uid = useAuth().user?.uid;
  return useSWR(enabled && uid ? ['characters', uid] : null, async () =>
    (await api.request('/v1/characters', { cache: 'no-store', suppressGlobalError: true }) as { characters: ListedCharacter[] }).characters, { revalidateOnFocus: false });
}

/** The people of the world and the published characters. */
function useListedContacts(enabled: boolean) {
  const { language } = useAppI18n();
  const { currentWorld } = useWorld();
  const { data, error, mutate } = usePublishedCharacters(enabled);
  const people = currentWorld?.characters ?? NOBODY;
  const contacts = useMemo(() => listContacts(people, data, language), [people, data, language]);
  return { ...contacts, people, characters: data, failed: !!error && !data, readAgain: () => void mutate(), settled: !!currentWorld && (!!data || !!error) };
}

/** The drafts of the player that can already talk. A published one stands among the characters, so it is only listed again once it was changed. */
function useDraftContacts() {
  const uid = useAuth().user?.uid;
  const { language } = useAppI18n();
  const drafts = useDrafts();
  const wanted = drafts.data?.filter(({ kind, state, changed }) => kind === 'character' && (state !== 'live' || changed));
  const cards = useSWR(uid && wanted?.length ? ['draft-characters', uid, ...wanted.map(({ id, changedAt }) => `${id} ${changedAt}`)] : null, () =>
    Promise.all(wanted!.map(async ({ id }) => {
      try {
        return { id, ...await api.request(`/studio/drafts/${id}/character`, { suppressGlobalError: true }) as { character: DraftCharacter; portrait: string | null; trial: boolean } };
      } catch (error) {
        // Another device may have deleted it just now.
        if (error instanceof ApiRequestError && error.status === 404) return null;
        throw error;
      }
    })), { keepPreviousData: true });
  const contacts = (cards.data ?? NOBODY).flatMap((card): Contact[] =>
    card?.trial ? [{ ...cardContact(draftKey(card.id), { ...card.character, portrait: card.portrait }, language), draftId: card.id }] : []);
  return { contacts, failed: !!(drafts.error ?? cards.error) };
}

export function useContacts() {
  const listed = useListedContacts(true);
  const drafts = useDraftContacts();
  return { world: listed.world, published: listed.published, drafts: drafts.contacts, failed: listed.failed || drafts.failed };
}

type Trial = ListedCharacter & { characterId: string };

/** The newest version of a draft; null when nobody can talk to it. */
async function askTrial(draftId: string, signal: AbortSignal): Promise<Trial | null> {
  const response = await fetchFromServer(`${import.meta.env.VITE_STUDIO_ORIGIN}/character/${draftId}/trial`, { cache: 'no-store', signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new ApiRequestError(describeApiError(null, response.status), response.status, null);
  return await response.json() as Trial;
}

const TRIAL_ENDPOINT = '/character/trial';

interface Answer {
  question: string | null;
  draftId: string;
  trial: Trial | null | undefined;
  /** Whether there was no answer. The last picture stays, but nobody knows which version to talk to. */
  failed?: boolean;
  /** Whether the draft was changed since the last answer, which begins a new conversation. */
  renewed: boolean;
}

const answered = (last: Answer | undefined, question: string | null, draftId: string, trial: Trial | null): Answer =>
  ({ question, draftId, trial, renewed: !!trial && last?.draftId === draftId && !!last.trial && last.trial.characterId !== trial.characterId });

/** Asks for the version of a draft anew whenever the player comes to it or opens the chat, because it may have changed since. */
function useTrial(draftId: string | undefined, home: boolean, chatting: boolean) {
  const [attempt, setAttempt] = useState(0);
  const question = home && draftId ? `${draftId} ${chatting} ${attempt}` : null;
  const [answer, setAnswer] = useState<Answer>();
  useEffect(() => {
    if (!question || !draftId) return;
    const controller = new AbortController();
    const { notice, dismiss } = useGlobalRequestErrorStore.getState();
    askTrial(draftId, controller.signal).then((trial) => {
      if (controller.signal.aborted) return;
      if (notice?.endpoint === TRIAL_ENDPOINT) dismiss();
      setAnswer((last) => answered(last, question, draftId, trial));
    }, (error: unknown) => {
      if (controller.signal.aborted) return;
      reportGlobalRequestError(error, { endpoint: TRIAL_ENDPOINT, retry: () => setAttempt((count) => count + 1) });
      setAnswer((last) => ({ question, draftId, trial: last?.draftId === draftId ? last.trial : undefined, failed: true, renewed: false }));
    });
    return () => {
      controller.abort();
      // The picture may stay, but the next chat needs a new answer.
      setAnswer((last) => last && { ...last, question: null });
    };
  }, [draftId, question]);
  const asking = question !== null && answer?.question !== question;
  const trial = answer?.draftId === draftId ? answer?.trial : undefined;
  const characterId = trial?.characterId;
  /** Whether there is another version than the one that the chat service does not know any more. */
  const renew = useCallback(async () => {
    if (!draftId) return false;
    const newest = await askTrial(draftId, AbortSignal.timeout(15_000)).catch(() => undefined);
    if (newest === undefined || newest?.characterId === characterId) return false;
    // The player may have chosen somebody else meanwhile.
    setAnswer((last) => last?.draftId === draftId ? answered(last, last.question, draftId, newest) : last);
    return true;
  }, [characterId, draftId]);
  const failed = answer?.draftId === draftId && !!answer?.failed;
  return { ready: !asking && !failed, asking, trial: trial ?? undefined, gone: !asking && !failed && trial === null, renewed: !asking && answer?.draftId === draftId && !!answer?.renewed, renew };
}

interface ActiveContact {
  contact: Contact | undefined;
  asking: boolean;
  gone: boolean;
  /** Whether a new version of the draft has just begun a new conversation. */
  renewed: boolean;
  renew: () => Promise<boolean>;
  /** Only while the list with the chosen one could not be read: nobody takes their place then, or the player would talk to somebody else. */
  readAgain?: () => void;
}

/** The one on the home page. Without a choice, or when the chosen one has left, somebody who can talk stands there. */
export function useActiveContact(home: boolean, chatting: boolean): ActiveContact {
  const key = useCharacterStore((state) => state.activeCharacterId);
  const { language } = useAppI18n();
  const { currentWorld } = useWorld();
  const { world, published, people, characters, failed, readAgain, settled } = useListedContacts(home);
  const draftId = draftOf(key);
  const unread = settled && failed && !!key && !draftId && !world.some((candidate) => candidate.key === key);
  const { trial, ready, asking, gone, renewed, renew } = useTrial(draftId, home, chatting);
  const contact = useMemo((): Contact | undefined => {
    if (draftId) return trial && { ...cardContact(draftKey(draftId), trial, language), characterId: ready ? trial.characterId : undefined, draftId };
    if (!settled || unread) return undefined;
    const first = people.find(({ id }) => id === currentWorld?.world.defaultCharacter);
    const contacts = [...world, ...published];
    return contacts.find((candidate) => candidate.key === key)
      ?? defaultContact(contacts, first) ?? (first ? personContact(first, characters, language) : contacts[0]);
  }, [characters, currentWorld, draftId, key, language, people, published, ready, settled, trial, unread, world]);
  return { contact, asking, gone, renewed, renew, readAgain: unread ? readAgain : undefined };
}
