import { useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

import { useWorld } from '@/contexts/WorldContext';
import { useLocations } from '@/hooks/useLocations';
import { useMapStore } from '@/stores/mapStore';
import { usePanelStore } from '@/stores/panelStore';
import { resolveAssetUrl } from '@/lib/resolveAssetUrl';
import { useAppI18n } from '@/i18n/useAppI18n';
import { setInputDisabled } from '../GaussSplattingScene/inputState';

import { LiquidGlass } from '../ui/liquid-glass';
import { RegionMapView } from '../map/RegionMapView';

export function MapPanel() {
  const { t } = useAppI18n();
  const { isOpen, activePanel, closePanel } = usePanelStore();
  const isMapOpen = isOpen && activePanel?.panelType === 'map';

  const {
    zoomLevel,
    selectedRealmId,
    currentLocationId,
    closeMap,
    selectRealm,
    stepBack,
  } = useMapStore();

  const { currentWorld } = useWorld();
  const { realms, regions, locations } = useLocations();
  const mapBackgroundUrl = resolveAssetUrl(currentWorld?.world.coverImage);
  const selectedRealm = realms.find((realm) => realm.id === selectedRealmId) ?? null;
  const panelTitle = useMemo(() => {
    if (zoomLevel === 'town') {
      return `${t('panel.map.noviceBranchTitle')} ${t('panel.map.visionMode')}`;
    }
    const base = selectedRealm?.name ?? t('panel.map.realmRoot');
    return `${base} ${t('panel.map.visionMode')}`;
  }, [zoomLevel, selectedRealm?.name, t]);

  // Gamebar map is always read-only and opens at the realm root.
  useEffect(() => {
    if (!isMapOpen) return;
    useMapStore.setState({
      zoomLevel: 'realm',
      selectedRealmId: null,
    });
  }, [isMapOpen]);

  useEffect(() => {
    return () => closeMap();
  }, [closeMap]);

  const handleClose = useCallback(() => {
    closeMap();
    closePanel();
  }, [closeMap, closePanel]);

  const handleSelectRealm = useCallback((realmId: string) => {
    selectRealm(realmId);
  }, [selectRealm]);

  // Disable player input when map is open
  useEffect(() => {
    if (!isMapOpen) return;
    setInputDisabled(true);
    return () => setInputDisabled(false);
  }, [isMapOpen]);

  if (!isMapOpen) {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[1100] flex flex-col px-2 pt-[var(--mobile-overlay-top)] pb-[var(--mobile-overlay-bottom)] sm:p-4"
        data-testid="map-panel"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      >
        <LiquidGlass
          className="h-full mobile-overlay-frame [&_.glass]:h-full [&_.glass>div]:h-full"
          cornerRadius={20}
          fullWidth
          padding="6px"
        >
          <div className="relative h-full w-full overflow-hidden rounded-[14px]">
            {/* Floating title — centered between back and close buttons */}
            <div
              className="absolute top-3 left-14 right-14 z-20 text-center text-base font-semibold"
              style={{
                color: 'rgba(255, 255, 255, 0.95)',
                textShadow: '0 1px 10px rgba(0, 0, 0, 0.4), 0 0 20px rgba(147, 197, 253, 0.3)',
                letterSpacing: '0.03em',
              }}
            >
              {panelTitle}
            </div>
            {/* Floating close button */}
            <button
              className="absolute top-3 right-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm transition-colors active:bg-black/60"
              data-testid="map-panel-close"
              aria-label={t('common.close')}
              onClick={handleClose}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M3 3L11 11M3 11L11 3" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
            <RegionMapView
              realms={realms}
              regions={regions}
              locations={locations}
              backgroundImageUrl={mapBackgroundUrl}
              zoomLevel={zoomLevel as 'realm' | 'town'}
              selectedRealmId={selectedRealmId}
              currentLocationId={currentLocationId}
              onSelectRealm={handleSelectRealm}
              onBack={stepBack}
            />
          </div>
        </LiquidGlass>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
