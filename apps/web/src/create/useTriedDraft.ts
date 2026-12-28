import { isDraftWorld, TRIAL } from '@anify/module-contract/trial';
import { useRouterState } from '@tanstack/react-router';

import { draftSearch } from '@/explore-ue/draft';
import { useSave } from '@/hooks/useSave';

import { useDraft } from './drafts';

/** Studio adds the version behind the draft. */
const draftOf = (worldId?: string) => worldId && isDraftWorld(worldId) ? worldId.slice(TRIAL.length, worldId.lastIndexOf('-')) : undefined;

/** The draft that the player is trying out, if it is their own: every way out then leads back to its conversation. Studio knows no draft of somebody else, so whoever has only its link goes home. */
export function useTriedDraft(): string | undefined {
  const { save } = useSave();
  // The page that the player leaves stays mounted until the next one is there, and must not take the address of that one for its own.
  const { pathname, search } = useRouterState({ select: ({ location, resolvedLocation }) => resolvedLocation ?? location });
  const { room, world } = draftSearch(search);
  // Leaving an adventure changes the save before the page, whose address still has its world.
  const tried = pathname === '/explore' ? room ?? world : draftOf(save?.worldId) ?? draftOf(search.world);
  return useDraft(tried).data?.id;
}
