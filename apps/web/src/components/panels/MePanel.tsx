import { PlayerCard } from '@/components/me/PlayerCard';

import { CharacterPanel } from './CharacterPanel';

export function MePanel() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PlayerCard />
      <div className="min-h-0 flex-1"><CharacterPanel /></div>
    </div>
  );
}
