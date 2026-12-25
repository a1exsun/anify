import type { AdventureSession, CampaignZeroShowcaseStep } from '../../types.ts';

/** Campaign 0 walks the player through Anify's media in this fixed order. */
export const CAMPAIGN_ZERO_SHOWCASE: readonly CampaignZeroShowcaseStep[] = ['illustration', 'illustration', 'illustration', 'video', 'image'];

/** The step the GM commits next, or null once the showcase is complete. */
export function nextShowcaseStep(adventure: AdventureSession): CampaignZeroShowcaseStep | null {
  return CAMPAIGN_ZERO_SHOWCASE[adventure.showcase] ?? null;
}

/** Campaign 0 unlocks each memory once its showcase step is committed; other adventures never lock media. */
export function adventureMediaUnlocked(adventure: AdventureSession, kind: 'image' | 'video'): boolean {
  return !adventure.campaignZero || adventure.showcase > CAMPAIGN_ZERO_SHOWCASE.lastIndexOf(kind);
}
