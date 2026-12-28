import { isDraftWorld, TRIAL } from '@anify/module-contract/trial';
import { useLocation } from '@tanstack/react-router';

import { draftSearch } from '@/explore-ue/draft';
import { useSave } from '@/hooks/useSave';

import { useDraft } from './drafts';

/** Studio adds the version behind the draft. */
const draftOf = (worldId?: string) => worldId && isDraftWorld(worldId) ? worldId.slice(TRIAL.length, worldId.lastIndexOf('-')) : undefined;

/** The draft that the player is trying out, if it is their own: every way out then leads back to its conversation. Studio knows no draft of somebody else, so whoever has only its link goes home. */
export function useTriedDraft(): string | undefined {
  const { save } = useSave();
  const { pathname, search } = useLocation();
  const { room, world } = draftSearch(search);
  // Leaving an adventure changes the save before the page, whose address still has its world.
  const tried = pathname === '/explore' ? room ?? world : draftOf(save?.worldId) ?? draftOf(search.world);
  return useDraft(tried).data?.id;
}
