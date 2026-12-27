import { ArrowLeft, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { Location } from '@/hooks/useLocations';
import type { Realm, Region } from '@anify/module-contract';
import { NoviceBranchFixedMap } from '@/components/map/NoviceBranchFixedMap';
import { WorldIcon } from '@/components/ui/WorldPicture';

interface RegionMapViewProps {
  /** The realm with the ID of its world is the one with the places below. */
  worldId: string | undefined;
  realms: Realm[];
  regions: Region[];
  locations: Location[];
  backgroundImageUrl?: string;
  zoomLevel: 'realm' | 'town';
  selectedRealmId: string | null;
  currentLocationId?: string | null;
  onSelectRealm: (realmId: string) => void;
  /** Missing when there is no list of realms to go back to. */
  onBack?: () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function RegionMapView({
  worldId,
  realms,
  regions,
  locations,
  backgroundImageUrl,
  zoomLevel,
  selectedRealmId,
  currentLocationId = null,
  onSelectRealm,
  onBack,
}: RegionMapViewProps) {
  const { t } = useAppI18n();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoomScale, setZoomScale] = useState(1);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panStartX: number;
    panStartY: number;
  } | null>(null);

  const noviceLocations = useMemo(() => {
    const regionIds = new Set(regions.map((region) => region.id));
    return locations.filter((location) => {
      if (location.type === 'town' || regions.length === 0) return true;
      return !!location.regionId && regionIds.has(location.regionId);
    });
  }, [locations, regions]);

  const mapScale = zoomScale;
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 2.2;
  const ZOOM_STEP = 0.12;
  const getPanBounds = () => {
    const viewport = viewportRef.current;
    if (!viewport) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    const rect = viewport.getBoundingClientRect();
    const maxOffsetX = Math.max(0, (rect.width * mapScale - rect.width) / 2);
    const maxOffsetY = Math.max(0, (rect.height * mapScale - rect.height) / 2);
    return {
      minX: -maxOffsetX,
      maxX: maxOffsetX,
      minY: -maxOffsetY,
      maxY: maxOffsetY,
    };
  };

  useEffect(() => {
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
  }, [zoomLevel]);

  useEffect(() => {
    const bounds = getPanBounds();
    setPan((prev) => ({
      x: clamp(prev.x, bounds.minX, bounds.maxX),
      y: clamp(prev.y, bounds.minY, bounds.maxY),
    }));
  }, [mapScale, zoomLevel]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (zoomScale <= 1.001) return;
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panStartX: pan.x,
      panStartY: pan.y,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    const bounds = getPanBounds();
    setPan({
      x: clamp(dragState.panStartX + dx, bounds.minX, bounds.maxX),
      y: clamp(dragState.panStartY + dy, bounds.minY, bounds.maxY),
    });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId === event.pointerId) {
      dragStateRef.current = null;
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const delta = -event.deltaY;
    if (Math.abs(delta) < 1) return;
    const step = (delta > 0 ? 1 : -1) * Math.min(ZOOM_STEP, Math.abs(delta) * 0.002);
    setZoomScale((prev) => {
      const next = clamp(prev + step, ZOOM_MIN, ZOOM_MAX);
      if (next <= 1.001) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => clamp(prev + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => {
      const next = clamp(prev - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX);
      if (next <= 1.001) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl bg-black/20 text-white">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:36px_36px]" />

      <div className="relative z-10 flex h-full flex-col">
        <div
          ref={viewportRef}
          className={`relative flex-1 touch-none ${zoomScale > 1.001 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        >
          {zoomLevel === 'town' && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('panel.map.aria.back')}
              className="pointer-events-auto absolute top-3 left-3 z-[200] inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white/90 shadow-md backdrop-blur-sm transition hover:bg-black/65"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          <div className="pointer-events-auto absolute right-3 top-14 z-[200] flex flex-col gap-2">
            <button
              onClick={handleZoomIn}
              aria-label={t('panel.map.aria.zoomIn')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/30 text-white/80 transition hover:bg-black/45"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              onClick={handleZoomOut}
              aria-label={t('panel.map.aria.zoomOut')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/30 text-white/80 transition hover:bg-black/45"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
          </div>

          <div
            className="absolute inset-0 z-0"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${mapScale})`,
              transformOrigin: 'center center',
            }}
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: backgroundImageUrl ? `url(${backgroundImageUrl})` : undefined,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                opacity: backgroundImageUrl ? 1 : 0,
              }}
            />

            {zoomLevel === 'realm' && (
              <div className="pointer-events-auto absolute inset-0 overflow-y-auto overflow-x-hidden px-[clamp(0.75rem,3vw,1.25rem)] pb-[max(1rem,env(safe-area-inset-bottom))] pt-[4.5rem]">
                <div className="mx-auto flex w-full max-w-[22rem] flex-col gap-[clamp(0.65rem,2.2vw,0.9rem)] pb-6 sm:max-w-[24rem] sm:gap-4">
                  {realms.map((realm) => {
                    const blocked = realm.id !== worldId || realm.fogState === 'hidden' || !realm.accessible;
                    const isActive = selectedRealmId === realm.id;
                    const edgeMap: Record<string, string> = {
                      astraman: 'rgba(251,191,36,0.46)',
                      luminia: 'rgba(52,211,153,0.44)',
                      'dusk-shadow': 'rgba(192,132,252,0.42)',
                      'rock-balance': 'rgba(214,211,209,0.34)',
                      pyro: 'rgba(251,146,60,0.42)',
                    };
                    const glowMap: Record<string, string> = {
                      astraman: 'rgba(251,191,36,0.18)',
                      luminia: 'rgba(52,211,153,0.16)',
                      'dusk-shadow': 'rgba(192,132,252,0.16)',
                      'rock-balance': 'rgba(214,211,209,0.12)',
                      pyro: 'rgba(251,146,60,0.16)',
                    };
                    const edge = realm.id === worldId ? 'rgba(34,211,238,0.48)' : edgeMap[realm.id] ?? 'rgba(255,255,255,0.25)';
                    const glow = realm.id === worldId ? 'rgba(34,211,238,0.18)' : glowMap[realm.id] ?? 'rgba(255,255,255,0.12)';

                    return (
                      <div key={realm.id}>
                        <button
                          type="button"
                          onClick={() => !blocked && onSelectRealm(realm.id)}
                          disabled={blocked}
                          className={`w-full rounded-xl border px-3 py-2.5 text-left shadow-md backdrop-blur-xl transition sm:px-3.5 sm:py-3 ${
                            blocked ? 'cursor-not-allowed opacity-55' : 'cursor-pointer hover:brightness-110 active:scale-[0.99]'
                          }`}
                          style={{
                            borderColor: edge,
                            background: 'linear-gradient(165deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 100%)',
                            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.16), 0 0 14px ${glow}, 0 6px 16px rgba(0,0,0,0.08)`,
                          }}
                        >
                          <div className="flex items-start gap-2.5 sm:gap-3">
                            <span className="mt-0.5 shrink-0 text-base sm:text-lg"><WorldIcon icon={realm.icon} className="size-6 object-contain" /></span>
                            <div className="min-w-0 flex-1">
                              <div className="text-base font-semibold leading-tight text-white/95">
                                {realm.name}
                              </div>
                              <p className="mt-1 text-base leading-relaxed text-white/58">
                                {realm.description}
                              </p>
                            </div>
                            {isActive && (
                              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300 shadow-[0_0_8px_#fcd34d]" />
                            )}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {zoomLevel === 'town' && (
              <div className="pointer-events-none absolute inset-0">
                <NoviceBranchFixedMap
                  locations={noviceLocations}
                  currentLocationId={currentLocationId ?? null}
                />
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
