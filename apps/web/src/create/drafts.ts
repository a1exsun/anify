import useSWR from 'swr';

import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';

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

export function useDrafts() {
  const uid = useAuth().user?.uid;
  return useSWR(uid ? `/studio/drafts#${uid}` : null, async () => (
    await api.request('/studio/drafts', { suppressGlobalError: true }) as { drafts: ListedDraft[] }
  ).drafts);
}

export function useDraft(id: string) {
  const uid = useAuth().user?.uid;
  return useSWR(uid ? `/studio/drafts/${id}#${uid}` : null, () => api.request(`/studio/drafts/${id}`, { suppressGlobalError: true }) as Promise<Draft>);
}
