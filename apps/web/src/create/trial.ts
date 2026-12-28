const KEY = 'anify-create-trial';

/** The player leaves the page where this draft is made, to try it out. */
export const beginTrial = (draftId: string) => sessionStorage.setItem(KEY, draftId);
/** The player is back among all drafts. Not in the editor: React runs its effects again while the player leaves for the trial. */
export const endTrial = () => sessionStorage.removeItem(KEY);
/** The draft whose page the player came from. Every way out of the game leads back there. */
export const trialDraft = () => sessionStorage.getItem(KEY);
