import type { Place } from '@anify/module-contract/place';
import { useNavigate } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { GlassButton, GlassCard } from '@/components/ui/glass-card';
import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';

import { currentConnection, readConnections } from './connection';
import { ConnectionLink } from './ConnectionLink';
import { CreatePage } from './CreatePage';
import { beginDraft, refusalOf, type ListedDraft } from './drafts';
import { KIND_ICONS } from './kinds';
import { PlacePicker } from './PlacePicker';
import { Works } from './Works';

/** Where one kind begins, above the works of that kind. */
export function CreateKind({ kind }: { kind: ListedDraft['kind'] }) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const connection = user ? currentConnection(readConnections(user.uid)) : undefined;
  const [place, setPlace] = useState<Place>();
  const [beginning, setBeginning] = useState(false);
  const [refusal, setRefusal] = useState<'too_many_drafts' | 'off' | 'other'>();

  async function begin() {
    if (beginning) return;
    setBeginning(true);
    setRefusal(undefined);
    try {
      const { id } = await beginDraft(kind, place);
      await navigate({ to: '/create/$draftId', params: { draftId: id } });
    } catch (error) {
      const { error: code } = refusalOf(error);
      setRefusal(code === 'too_many_drafts' || code === 'off' ? code : 'other');
      setBeginning(false);
    }
  }

  const Icon = beginning ? Loader2 : KIND_ICONS[kind];
  return (
    <CreatePage aside={connection && <ConnectionLink connection={connection} />} back="/create" title={t(`create.${kind}.title`)}>
      {/* The card of a character can be filled in by hand, so it needs no connection. */}
      {connection && kind === 'room' ? (
        <GlassCard>
          <h2 className="mb-3 text-lg font-semibold text-white">{t('create.place.title')}</h2>
          <PlacePicker onChange={setPlace} value={place} />
          <GlassButton className="mt-4 min-h-11 w-full disabled:opacity-40" disabled={!place || beginning} onClick={() => void begin()}>{t('create.room.new')}</GlassButton>
        </GlassCard>
      ) : connection || kind === 'character' ? (
        <GlassCard className="cursor-pointer" onClick={() => void begin()} variant="hover">
          <button className="flex w-full items-center gap-4 py-2 text-left" disabled={beginning} type="button">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white"><Icon aria-hidden className={cn(beginning && 'animate-spin')} size={24} /></span>
            <span className="min-w-0">
              <span className="block text-lg font-semibold text-white">{t(`create.${kind}.new`)}</span>
              <span className="block text-base text-white/60">{t(`create.${kind}.newHint`)}</span>
            </span>
          </button>
        </GlassCard>
      ) : (
        <GlassCard>
          <h2 className="text-lg font-semibold text-white">{t('create.connectTitle')}</h2>
          <p className="mt-1 text-base leading-6 text-white/70">{t('create.connectBody')}</p>
          <GlassButton className="mt-4 min-h-11 w-full" onClick={() => void navigate({ to: '/settings', search: { section: 'connection' } })}>{t('create.connect')}</GlassButton>
        </GlassCard>
      )}
      {refusal && <p className="text-base text-amber-200" role="alert">{t(`create.newFailed.${refusal}`)}</p>}
      <Works kind={kind} />
    </CreatePage>
  );
}
