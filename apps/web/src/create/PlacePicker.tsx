import { BUILDINGS, PLACE_TYPES, type Place } from '@anify/module-contract/place';
import { Building2, Store, Trees } from 'lucide-react';
import { useId, useState } from 'react';

import { GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';

import { useTakenApartments } from './drafts';

const ICONS = { town: Store, apartment: Building2, wild: Trees };
const CHOSEN = 'peer-checked:border-amber-300 peer-checked:bg-amber-400/20 peer-focus-visible:outline-2 peer-focus-visible:outline-amber-200';

/** The choice of where a scene stands. It is nothing yet while an apartment has no door number. `room` is the ID of the scene itself, whose own apartment stays open to it. */
export function PlacePicker({ value, room, onChange }: { value?: Place; room?: string; onChange: (place?: Place) => void }) {
  const { t } = useAppI18n();
  const group = useId();
  const [type, setType] = useState(value?.type);

  function choose(next: Place['type']) {
    if (next === type) return;
    setType(next);
    onChange(next === 'apartment' ? undefined : { type: next });
  }

  return (
    <div className="@container space-y-4">
      <div aria-label={t('create.place.title')} className="grid gap-2 @lg:grid-cols-3" role="radiogroup">
        {PLACE_TYPES.map((name) => {
          const Icon = ICONS[name];
          return (
            <label key={name} className="relative block cursor-pointer">
              <input checked={type === name} className="peer sr-only" name={group} onChange={() => choose(name)} type="radio" />
              <span className={cn('flex h-full min-h-14 items-center gap-3 rounded-xl border border-white/15 bg-black/20 p-3 transition hover:bg-white/10', CHOSEN)}>
                <Icon aria-hidden className="shrink-0 text-white" size={24} />
                <span className="min-w-0">
                  <span className="block text-base font-semibold text-white">{t(`create.place.${name}.name`)}</span>
                  <span className="block text-base leading-6 text-white/70">{t(`create.place.${name}.about`)}</span>
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {type === 'apartment' && <Doors onChange={(unit) => onChange({ type: 'apartment', building: 'first', unit })} room={room} unit={value?.type === 'apartment' ? value.unit : undefined} />}
    </div>
  );
}

function Doors({ unit: chosen, room, onChange }: { unit?: number; room?: string; onChange: (unit: number) => void }) {
  const { t, language } = useAppI18n();
  const group = useId();
  const { data, error, mutate } = useTakenApartments();
  const { name, units } = BUILDINGS.first;
  if (!data) return error ? (
    <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
      <p className="text-base text-amber-200">{t('create.place.unread')}</p>
      <GlassButton className="min-h-11 px-4" onClick={() => void mutate()} variant="secondary">{t('common.retry')}</GlassButton>
    </div>
  ) : <p className="text-base text-white/70" role="status">{t('common.loading')}</p>;

  const taken = new Set(data.filter((door) => door.building === 'first' && (door.room === null || door.room !== room)).map(({ unit }) => unit));
  return (
    <fieldset>
      <legend className="text-base font-semibold text-white">{name[language]}</legend>
      <p className="mb-2 text-base leading-6 text-white/70">{t('create.place.doors')}</p>
      <div className="grid grid-cols-5 gap-2 @lg:grid-cols-10">
        {units.map((unit) => (
          <label key={unit} className={cn('relative block', !taken.has(unit) && 'cursor-pointer')}>
            <input aria-label={taken.has(unit) ? t('create.place.taken', { unit }) : String(unit)} checked={chosen === unit && !taken.has(unit)} className="peer sr-only" disabled={taken.has(unit)} name={group} onChange={() => onChange(unit)} type="radio" />
            <span className={cn('flex min-h-11 items-center justify-center rounded-lg border border-white/15 bg-black/20 text-base text-white tabular-nums transition', CHOSEN,
              taken.has(unit) ? 'border-dashed bg-transparent text-white/45 line-through' : 'hover:bg-white/10')}>{unit}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
