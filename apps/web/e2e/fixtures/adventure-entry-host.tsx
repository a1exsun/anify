import { useState } from 'react';

import { AdventureEntry } from '@/adventure-entry';
import { useSave } from '@/hooks/useSave';
import { useDispatch } from '@/hooks/useDispatch';
import { Route as ExploreRoute } from '@/routes/_game/_trpg/explore';
import { Route as SettingsRoute } from '@/routes/_user/settings';

// Stands in for the 3D explore host, which mounts the selector on its `adventure:worlds` point.
function Host() {
  const [open, setOpen] = useState(false);
  const { dispatch } = useDispatch();
  const { save } = useSave();
  return (
    <div className="p-4">
      <button data-testid="host-open" disabled={!save} onClick={() => setOpen(true)} type="button">adventure:worlds</button>
      <button data-testid="host-buy" onClick={() => void dispatch('explore.buy healing-potion 1').catch(() => undefined)} type="button">buy</button>
      {open && <AdventureEntry onClose={() => {
        (window as { hostCloses?: number }).hostCloses = ((window as { hostCloses?: number }).hostCloses ?? 0) + 1;
        setOpen(false);
      }} />}
    </div>
  );
}

for (const route of [ExploreRoute, SettingsRoute]) route.update({ component: Host } as never);
void import('@/main');
