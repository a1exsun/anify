import { useMemo } from 'react';

import type { Location } from '@/hooks/useLocations';
import { useAppI18n } from '@/i18n/useAppI18n';

type Props = {
  locations: Location[];
  currentLocationId: string | null;
};

type GraphEdge = {
  key: string;
  from: Location;
  to: Location;
};

export function AreaMap({ locations, currentLocationId }: Props) {
  const { t } = useAppI18n();
  const locationById = useMemo(
    () => new Map(locations.map((location) => [location.id, location])),
    [locations],
  );
  const edges = useMemo<GraphEdge[]>(() => {
    const seen = new Set<string>();
    const result: GraphEdge[] = [];
    for (const from of locations) {
      for (const connectedAreaId of from.connectedAreas) {
        const to = locationById.get(connectedAreaId);
        if (!to) continue;
        const key = [from.id, to.id].sort().join('::');
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({ key, from, to });
      }
    }
    return result;
  }, [locationById, locations]);
  const adventureLocations = useMemo(
    () => locations.filter((location) => location.type === 'adventure'),
    [locations],
  );
  const adventureNumberById = useMemo(
    () => new Map(adventureLocations.map((location, index) => [location.id, index + 1])),
    [adventureLocations],
  );

  return (
    <div className="pointer-events-none absolute inset-0 px-3 pb-5 pt-14">
      <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[17rem_minmax(0,1fr)] sm:grid-rows-1 sm:gap-3">
        <div className="grid min-h-0 min-w-0 place-items-center [container-type:size]">
          <div
            aria-label={t('panel.map.areaGraph')}
            className="relative size-[min(100cqw,100cqh)] select-none"
            role="group"
          >
            <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 100">
              <defs>
                <filter id="area-graph-glow" height="140%" width="140%" x="-20%" y="-20%">
                  <feGaussianBlur result="blur" stdDeviation="0.45" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <g filter="url(#area-graph-glow)">
                {edges.map(({ key, from, to }) => (
                  <line
                    data-edge={key}
                    key={key}
                    stroke={from.type === to.type ? 'rgba(148,163,184,0.42)' : 'rgba(251,191,36,0.58)'}
                    strokeDasharray={from.type === to.type ? '1.2 1.6' : undefined}
                    strokeLinecap="round"
                    strokeWidth="0.55"
                    x1={from.mapX}
                    x2={to.mapX}
                    y1={from.mapY}
                    y2={to.mapY}
                  />
                ))}
              </g>
            </svg>

            {/* HTML labels retain the base font size as the map viewport changes. */}
            {locations.map((location) => {
              const current = currentLocationId === location.id;
              const blocked = !location.unlocked;
              const position = { left: `${location.mapX}%`, top: `${location.mapY}%` };
              if (location.type === 'adventure') {
                return (
                  <span
                    aria-current={current ? 'location' : undefined}
                    className={`absolute flex min-h-8 min-w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border px-1 text-base font-extrabold ${current ? 'border-yellow-200 bg-amber-800 text-yellow-200' : 'border-red-300 bg-red-950 text-white'} ${blocked ? 'opacity-35' : ''}`}
                    data-area-id={location.id}
                    key={location.id}
                    style={position}
                  >
                    {adventureNumberById.get(location.id)}
                  </span>
                );
              }

              return (
                <span
                  aria-current={current ? 'location' : undefined}
                  className={`absolute w-max max-w-36 -translate-x-1/2 -translate-y-1/2 rounded-lg border px-2 py-1 text-center text-base font-bold leading-tight ${current ? 'border-yellow-200 bg-blue-800' : 'border-sky-300 bg-slate-900'} text-white ${blocked ? 'opacity-35' : ''}`}
                  data-area-id={location.id}
                  key={location.id}
                  style={position}
                >
                  {location.name}
                </span>
              );
            })}
          </div>
        </div>

        <aside
          aria-label={t('panel.map.adventureLegend')}
          className="pointer-events-auto max-h-[34vh] min-h-0 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2 backdrop-blur-sm sm:order-first sm:max-h-none"
        >
          <div className="mb-2 px-1 text-base font-semibold uppercase tracking-[0.12em] text-white/65">
            {t('panel.map.adventureLegend')}
          </div>
          <ol className="grid grid-cols-2 gap-1 sm:grid-cols-1">
            {adventureLocations.map((location) => {
              const current = currentLocationId === location.id;
              return (
                <li
                  aria-current={current ? 'location' : undefined}
                  className={`flex min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 text-base leading-tight ${
                    current
                      ? 'border-amber-200/80 bg-amber-400/15 text-amber-100'
                      : 'border-white/10 bg-white/5 text-white/85'
                  } ${location.unlocked ? '' : 'opacity-40'}`}
                  data-area-id={location.id}
                  key={location.id}
                >
                  <span className="inline-flex min-h-7 min-w-7 shrink-0 px-1 items-center justify-center rounded-full border border-red-300/70 bg-red-950/80 text-base font-bold text-white">
                    {adventureNumberById.get(location.id)}
                  </span>
                  <span className="min-w-0">{location.name}</span>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
    </div>
  );
}
