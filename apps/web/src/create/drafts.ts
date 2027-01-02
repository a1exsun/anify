import type { DraftCharacter } from '@anify/module-contract/character';
import type { Apartment, Place } from '@anify/module-contract/place';
import useSWR from 'swr';

import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { ApiRequestError } from '@/lib/api-error';
import { fetchFromServer } from '@/lib/fetchFromServer';

import type { Card, CardFiles } from './character';

export interface ListedDraft {
  id: string;
  kind: 'room' | 'world' | 'character';
  /** Empty until the AI has given one. */
  name: string;
  changedAt: string;
  preview: string | null;
  /** What became of the last submission. The draft can always be changed further. */
  state: 'draft' | 'submitted' | 'live' | 'declined';
  /** Whether it was changed since the last submission. */
  changed: boolean;
  pullRequest: string | null;
  /** Where a room stands. Null for the other kinds, and for a room from before places were chosen. */
  place: Place | null;
}

export interface Draft extends ListedDraft {
  /** Whoever has it can change the draft: only for the frame that shows it, never stored or shown. */
  link: string;
  guide: string;
}

/** The reason that Studio gives for a refusal. */
export const refusalOf = (error: unknown): { error?: string; issues?: string[]; pullRequests?: string[] } =>
  error instanceof ApiRequestError && error.payload !== null && typeof error.payload === 'object' ? error.payload : {};

const request = (path: string, method = 'GET', body?: object) => api.request(`/studio/drafts${path}`, { method, body: body instanceof FormData ? body : body && JSON.stringify(body), suppressGlobalError: true });

export const beginDraft = (kind: Draft['kind'], place?: Place) => request('', 'POST', { kind, place }) as Promise<Draft>;
/** This takes no apartment yet. Only submitting does. */
export const placeDraft = (id: string, place: Place) => request(`/${id}/place`, 'PUT', place);
export const deleteDraft = (id: string) => request(`/${id}`, 'DELETE');
/** `version` is the one that the player has read. Studio refuses any other. */
export const submitDraft = (id: string, author: string, version: number) => request(`/${id}/submit`, 'POST', { licence: 'CC-BY-4.0', author, version }) as Promise<Pick<Draft, 'state' | 'pullRequest'>>;

export function useDrafts(enabled = true) {
  const uid = useAuth().user?.uid;
  return useSWR(enabled && uid ? ['drafts', uid] : null, async () => (await request('') as { drafts: ListedDraft[] }).drafts);
}

export function useDraft(id?: string) {
  const uid = useAuth().user?.uid;
  return useSWR(uid && id ? ['drafts', uid, id] : null, async () => {
    // The address of the page comes from anywhere, and with slashes it would lead to another part of Anify.
    if (!/^[\w-]{32}$/.test(id!)) throw new ApiRequestError('There is no such draft.', 404, { error: 'not_found' });
    return await request(`/${id}`) as Draft;
  }, { shouldRetryOnError: (error) => refusalOf(error).error !== 'not_found' });
}

/** `room` is the ID of the room behind the door if it belongs to this player. */
export function useTakenApartments() {
  const uid = useAuth().user?.uid;
  return useSWR(uid ? ['taken-apartments', uid] : null, async () => (await request('/apartments') as { taken: (Omit<Apartment, 'type'> & { room: string | null })[] }).taken);
}

export const readCard = (id: string) => request(`/${id}/character`) as Promise<Card>;
export function writeCard(id: string, version: number, character: DraftCharacter, files: CardFiles = {}) {
  const form = new FormData();
  form.set('version', String(version));
  form.set('character', JSON.stringify(character));
  for (const name of ['portrait', 'model'] as const) if (files[name] !== undefined) form.set(name, files[name] ?? '');
  return request(`/${id}/character`, 'PUT', form) as Promise<Card>;
}

type Both = Record<'zh' | 'en', string>;
/** What the AI wrote as the name and the description, which become public. From Studio, because the page of the draft runs the code of the AI. */
export function useTexts({ id, kind, changedAt }: Draft) {
  return useSWR(kind !== 'character' && ['draft-texts', id, changedAt], async () => {
    const response = await fetchFromServer(`${import.meta.env.VITE_STUDIO_ORIGIN}/${kind}/${id}/${kind === 'room' ? 'room.json' : 'trial'}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json() as { /** Of a room. */ id?: string; version: number; name: Both; description: Both };
  });
}
