import useSWR from 'swr';

import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { ApiRequestError } from '@/lib/api-error';

export interface ListedDraft {
  id: string;
  kind: 'room' | 'world';
  /** Empty until the AI has given one. */
  name: string;
  changedAt: string;
  preview: string | null;
  /** What became of the last submission. The draft can always be changed further. */
  state: 'draft' | 'submitted' | 'live' | 'declined';
  pullRequest: string | null;
}

export interface Draft extends ListedDraft {
  /** Whoever has it can change the draft: only for the frame of the room, never stored or shown. */
  link: string;
  guide: string;
}

/** The reason that Studio gives for a refusal. */
export const refusalOf = (error: unknown): { error?: string; issues?: string[]; pullRequests?: string[] } =>
  error instanceof ApiRequestError && error.payload !== null && typeof error.payload === 'object' ? error.payload : {};

const request = (path: string, method = 'GET', body?: object) => api.request(`/studio/drafts${path}`, { method, body: body && JSON.stringify(body), suppressGlobalError: true });

export const beginRoom = () => request('', 'POST', { kind: 'room' }) as Promise<Draft>;
export const deleteDraft = (id: string) => request(`/${id}`, 'DELETE');
export const submitDraft = (id: string, author: string) => request(`/${id}/submit`, 'POST', { licence: 'CC-BY-4.0', author }) as Promise<Pick<Draft, 'state' | 'pullRequest'>>;

export function useDrafts() {
  const uid = useAuth().user?.uid;
  return useSWR(uid ? ['drafts', uid] : null, async () => (await request('') as { drafts: ListedDraft[] }).drafts);
}

export function useDraft(id: string) {
  const uid = useAuth().user?.uid;
  return useSWR(uid ? ['drafts', uid, id] : null, () => request(`/${id}`) as Promise<Draft>);
}
