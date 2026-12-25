import type { AdventureResolution, AdventureSession, CampaignZeroShowcaseStep } from '../../types.ts';

/** Campaign 0 walks the player through Anify's media in this fixed order. */
export const CAMPAIGN_ZERO_SHOWCASE: readonly CampaignZeroShowcaseStep[] = ['illustration', 'illustration', 'illustration', 'video', 'image'];

/** The step the GM commits next, or null once the showcase is complete. */
export function nextShowcaseStep(adventure: AdventureSession): CampaignZeroShowcaseStep | null {
  return CAMPAIGN_ZERO_SHOWCASE[adventure.showcase] ?? null;
}

interface CampaignZeroStep {
  step: number;
  story: string;
  commit: string;
}

const ANY_FEATURE = 'At least one Anify feature: items, gold, questOffers, showcase, battle or adventureEnd.';
const DOOR_FEATURE = 'showcase "illustration" with exactly three choices, after calling anify_generate_adventure_image with this operation_id.';

/** What the GM is told about every step, both with the check and when a commit is rejected. */
const CAMPAIGN_ZERO_STEPS: readonly CampaignZeroStep[] = [
  { story: 'Follow the truncated decree: its clause about the raiders\' reinforcements was cut before it was sent on. Lyra comes looking for the protagonist and joins the party.', commit: ANY_FEATURE },
  { story: 'Follow the evidence deeper into the cover-up while the protagonist, ever wearier, keeps pulling records.', commit: ANY_FEATURE },
  { story: 'Wherever the story has led, bring the protagonist and Lyra to a sealed great door. Play it as real and never hint otherwise.', commit: ANY_FEATURE },
  { story: 'The sealed door stands before the party, bound in chains and a great lock, overgrown with vines and white lilies.', commit: DOOR_FEATURE },
  { story: 'The door slowly opens onto a sea of stars, feathers drifting down.', commit: DOOR_FEATURE },
  { story: 'The party steps through and sees, far off in the star sea, the figure of a girl in white light.', commit: DOOR_FEATURE },
  { story: 'The protagonist crosses the star sea and meets the girl. On the way its light replays the decree being cut before it reached Arithane, and the protagonist traces the severed clause to the Grand Elder\'s seal. He never confesses on screen.', commit: 'showcase "video" and flags ["campaign-zero-oracle-doubt-traced"], with exactly three choices.' },
  { story: 'The girl turns and looks at the protagonist. She gives her name as Anify, and she joins the party. Reveal nothing else: no other name, not what she is, not that anything here will end.', commit: 'showcase "image" with exactly three choices.' },
  { story: 'A corrupted beast claws out of the dark at the edge of the star sea, and the protagonist, Lyra and the girl who calls herself Anify stand to fight it.', commit: 'battle { "enemyId": "corrupted-forest-wolf" } with choices [].' },
  { story: 'After the battle the star sea gives way, and the three streak across the night sky as a falling star that comes down on the Stargazer Temple Plaza. Then the protagonist jolts awake at the desk in the sealed archive, keeping only the memory of the girl who called herself Anify. Never explain the dream or name the girl.', commit: 'adventureEnd { "reason": "completed", "flagsSet": ["campaign-zero-falling-star", "campaign-zero-oracle-doubt-traced"] } with choices [].' },
].map((entry, index) => ({ step: index + 1, ...entry }));

/** The Campaign 0 step the current player turn must deliver, or null in any other adventure. */
export function campaignZeroStep(adventure: AdventureSession): CampaignZeroStep | null {
  if (!adventure.campaignZero) return null;
  let step = 4 + adventure.showcase;
  if (adventure.turnCount <= 3) step = adventure.turnCount;
  // Every showcase commit leaves three choices, so none are left only once the battle was fought.
  else if (!nextShowcaseStep(adventure) && adventure.choices.length === 0) step = 10;
  return CAMPAIGN_ZERO_STEPS[step - 1]!;
}

export function deliversCampaignZeroStep(
  adventure: AdventureSession,
  { step }: CampaignZeroStep,
  resolution: Pick<AdventureResolution, 'items' | 'gold' | 'questOffers' | 'showcase'> & { battle: boolean; adventureEnd: boolean },
): boolean {
  const { items, gold, questOffers, showcase, battle, adventureEnd } = resolution;
  if (step <= 3) return Boolean(items?.length || gold !== undefined || questOffers?.length || showcase || battle || adventureEnd);
  if (step === 9) return battle;
  if (step === 10) return adventureEnd;
  return showcase === nextShowcaseStep(adventure) && !battle && !adventureEnd;
}

/** Campaign 0 unlocks each memory once its showcase step is committed; other adventures never lock media. */
export function adventureMediaUnlocked(adventure: AdventureSession, kind: 'image' | 'video'): boolean {
  return !adventure.campaignZero || adventure.showcase > CAMPAIGN_ZERO_SHOWCASE.lastIndexOf(kind);
}
