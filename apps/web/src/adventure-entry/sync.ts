import { mutate } from 'swr';

import { reloadSave } from '@/hooks/useSave';
import { api } from '@/lib/api';
import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { parseCompanions, type CompanionsState } from './responses';

export const COMPANIONS_PATH = '/v1/player/companions';

export function getCompanionsKey(uid: string): string {
  return `${COMPANIONS_PATH}#${uid}`;
}

export async function fetchCompanions(): Promise<CompanionsState> {
  return parseCompanions(await api.request(COMPANIONS_PATH, { suppressGlobalError: true }));
}

/** Read which reality Engine has active and publish it; rejects without publishing a partial state. */
export async function reloadActiveSlot() {
  const uid = getCurrentAuthUser()?.uid;
  if (!uid) throw new Error('Not authenticated.');
  const companions = await fetchCompanions();
  const save = await reloadSave();
  await mutate(getCompanionsKey(uid), companions, { revalidate: false });
  return { active: companions.active, save };
}
