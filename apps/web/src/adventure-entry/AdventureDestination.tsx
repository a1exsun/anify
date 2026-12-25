import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useGmConversation } from '@/contexts/GmConversationContext';
import { useWorld } from '@/contexts/WorldContext';
import { useDispatch } from '@/hooks/useDispatch';
import { useAppI18n } from '@/i18n/useAppI18n';
import type { CoreSaveData } from '@/types/engine';
import { errorCode } from './refusals';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './styles';
import { useAdventureEntry } from './useAdventureEntry';

/**
 * Between adventures a companion save rests in one of its world's towns. The player picks the next
 * area from that save here, and can always return to reality even when the world cannot be read.
 */
export function AdventureDestination({ save, ended }: { save: CoreSaveData; ended: boolean }) {
  const { t } = useAppI18n();
  const { currentWorld, error: worldError } = useWorld();
  const { streaming } = useGmConversation();
  const { dispatch } = useDispatch();
  const { leave, loading, error } = useAdventureEntry();
  const [entering, setEntering] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  // A finished adventure returns to reality by itself; if that fails the button below remains.
  const returnedRef = useRef(false);
  useEffect(() => {
    if (!ended || streaming || returnedRef.current) return;
    returnedRef.current = true;
    void leave().catch(() => undefined);
  }, [ended, leave, streaming]);

  const world = currentWorld?.world.id === save.worldId ? currentWorld : null;
  if (!world && !worldError) return null;

  const areas = world?.areas ?? [];
  const town = areas.find(({ id }) => id === save.currentAreaId);
  const destinations = areas.filter((area) => (
    area.type === 'adventure' && area.unlocked
    && town?.connectedAreas.includes(area.id) && area.connectedAreas.includes(town.id)
  ));
  const busy = loading || entering || streaming;

  const go = async (areaId: string) => {
    setEntering(true);
    setRefusal(null);
    try {
      const result = await dispatch(`explore.enter ${areaId}`);
      if (!result.success) setRefusal(result.message);
    } catch (cause) {
      // The global notice already covers a failed request; a refusal also needs its reason here.
      const code = errorCode(cause);
      if (code) setRefusal(t(`adventureEntry.error.${code}`));
    } finally {
      setEntering(false);
    }
  };

  return (
    <div className="absolute inset-0 z-[7] flex items-center justify-center overflow-y-auto px-4 py-[var(--mobile-dock-top)]" data-testid="adventure-destination">
      <LiquidGlass className="w-full max-w-lg" cornerRadius={24} fullWidth padding="20px">
        <section aria-busy={busy} className="max-h-[80dvh] w-full space-y-4 overflow-y-auto text-white">
          <h1 className="text-xl font-semibold">{t('adventureEntry.chooseArea')}</h1>
          {town && save.companion && (
            <p className="text-base leading-6 text-white/75 [overflow-wrap:anywhere]">
              {t('adventureEntry.chooseAreaHint', { companion: save.companion.name, area: town.name })}
            </p>
          )}
          {busy && (
            <p className="flex items-center gap-2 text-base text-white/75" role="status">
              <Loader2 aria-hidden className="animate-spin" size={18} />
              {t('common.loading')}
            </p>
          )}
          {(refusal ?? error) && <p className="text-base leading-6 text-red-200" role="alert">{refusal ?? error}</p>}
          {destinations.map((area) => (
            <button key={area.id} className={PRIMARY_BUTTON} data-testid={`adventure-destination-${area.id}`} disabled={busy} onClick={() => void go(area.id)} type="button">
              {area.name}
            </button>
          ))}
          {destinations.length === 0 && (
            <p className="text-base leading-6 text-white/75" data-testid="adventure-destination-empty">{t('adventureEntry.noAreas')}</p>
          )}
          <button className={SECONDARY_BUTTON} data-testid="adventure-destination-leave" disabled={busy} onClick={() => void leave().catch(() => undefined)} type="button">
            {t('adventureEntry.leave')}
          </button>
        </section>
      </LiquidGlass>
    </div>
  );
}
