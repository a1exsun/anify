import { useState } from 'react';

import { useWorld } from '@/contexts/WorldContext';
import { useDispatch } from '@/hooks/useDispatch';
import { useAppI18n } from '@/i18n/useAppI18n';
import type { CoreSaveData } from '@/types/engine';
import { errorCode } from './refusals';

/** The adventure areas next to the town in which the save rests, and the way into them. */
export function useDestinations(save: CoreSaveData | null) {
  const { t } = useAppI18n();
  const { currentWorld, error: worldError } = useWorld();
  const { dispatch } = useDispatch();
  const [entering, setEntering] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const world = save && currentWorld?.world.id === save.worldId ? currentWorld : null;
  const areas = world?.areas ?? [];
  const town = areas.find(({ id }) => id === save?.currentAreaId);
  const destinations = areas.filter((area) => (
    area.type === 'adventure' && area.unlocked
    && town?.connectedAreas.includes(area.id) && area.connectedAreas.includes(town.id)
  ));

  /** True when Engine let the player in. */
  const go = async (areaId: string): Promise<boolean> => {
    setEntering(true);
    setRefusal(null);
    try {
      const result = await dispatch(`explore.enter ${areaId}`);
      if (!result.success) setRefusal(result.message);
      return result.success;
    } catch (cause) {
      // The global notice already covers a failed request; a refusal also needs its reason here.
      const code = errorCode(cause);
      if (code) setRefusal(t(`adventureEntry.error.${code}`));
      return false;
    } finally {
      setEntering(false);
    }
  };

  return { ready: Boolean(world || worldError), town, destinations, entering, refusal, go };
}
