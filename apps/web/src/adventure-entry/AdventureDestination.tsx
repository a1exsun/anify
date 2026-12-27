import { Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useGmConversation } from '@/contexts/GmConversationContext';
import { useAppI18n } from '@/i18n/useAppI18n';
import type { CoreSaveData } from '@/types/engine';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './styles';
import { useAdventureEntry } from './useAdventureEntry';
import { useDestinations } from './useDestinations';

/**
 * Between adventures a companion save rests in one of its world's towns. The player picks the next
 * area from that save here, and can always return to reality even when the world cannot be read.
 */
export function AdventureDestination({ save, ended }: { save: CoreSaveData; ended: boolean }) {
  const { t } = useAppI18n();
  const { streaming } = useGmConversation();
  const { leave, loading, error } = useAdventureEntry();
  const { ready, town, destinations, entering, refusal, go } = useDestinations(save);

  // A finished adventure returns to reality by itself; if that fails the button below remains.
  const returnedRef = useRef(false);
  useEffect(() => {
    if (!ended || streaming || returnedRef.current) return;
    returnedRef.current = true;
    void leave().catch(() => undefined);
  }, [ended, leave, streaming]);

  if (!ready) return null;
  const busy = loading || entering || streaming;

  return (
    // Begins below the 58px of the Dock, which stays in use: this is the place to shop before an adventure.
    <div className="absolute inset-x-0 bottom-0 top-[calc(var(--mobile-dock-top)+58px)] z-[7] flex items-center justify-center overflow-y-auto px-4 pt-2 pb-[var(--mobile-dock-top)]" data-testid="adventure-destination">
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
