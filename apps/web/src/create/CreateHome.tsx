import { Link, useNavigate } from '@tanstack/react-router';
import { Loader2, Plus, Sofa, Trash2 } from 'lucide-react';

import { GlassBadge, GlassButton, GlassCard, GlassContainer } from '@/components/ui/glass-card';
import { formatDate } from '@/i18n/format';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';

import { ConnectionLink } from './ConnectionLink';
import { useDrafts, type ListedDraft } from './drafts';
import { fakeConnection } from './fake';

const STATE_STYLES: Record<ListedDraft['state'], string> = {
  draft: '',
  submitted: 'border-amber-300/40 bg-amber-400/15 text-amber-100',
  live: 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100',
  declined: 'border-red-300/40 bg-red-400/15 text-red-100',
};

export function CreateHome() {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const { data: drafts, error, mutate } = useDrafts();
  const connection = fakeConnection();

  return (
    <GlassContainer>
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-white">{t('create.title')}</h1>
          {connection && <ConnectionLink name={connection} />}
        </div>
        <p className="text-base leading-6 text-white/75">{t('create.intro')}</p>

        {connection ? (
          <GlassCard className="cursor-pointer" onClick={() => void navigate({ to: '/create/$draftId', params: { draftId: 'pink' } })} variant="hover">
            <button className="flex w-full items-center gap-4 py-2 text-left" type="button">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white"><Plus aria-hidden size={24} /></span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold text-white">{t('create.newRoom')}</span>
                <span className="block text-base text-white/60">{t('create.newRoomHint')}</span>
              </span>
            </button>
          </GlassCard>
        ) : (
          <GlassCard>
            <h2 className="text-lg font-semibold text-white">{t('create.connectTitle')}</h2>
            <p className="mt-1 text-base leading-6 text-white/70">{t('create.connectBody')}</p>
            <GlassButton className="mt-4 min-h-11 w-full" onClick={() => void navigate({ to: '/settings' })}>{t('create.connect')}</GlassButton>
          </GlassCard>
        )}

        <h2 className="pt-2 text-base font-medium text-white/75">{t('create.mine')}</h2>
        {drafts?.length ? drafts.map((draft) => <DraftCard key={draft.id} draft={draft} />)
          : error ? (
            <GlassCard className="text-center">
              <p className="text-base text-white/70" role="alert">{t('create.listFailed')}</p>
              <GlassButton className="mt-3 min-h-11 px-5" onClick={() => void mutate()}>{t('common.retry')}</GlassButton>
            </GlassCard>
          ) : drafts ? <GlassCard><p className="py-6 text-center text-base text-white/60">{t('create.empty')}</p></GlassCard>
            : <div className="flex justify-center py-12" role="status"><Loader2 aria-label={t('common.loading')} className="size-8 animate-spin text-white/50" /></div>}
      </div>
    </GlassContainer>
  );
}

function DraftCard({ draft: { id, name, changedAt, preview, state } }: { draft: ListedDraft }) {
  const { t } = useAppI18n();
  return (
    <GlassCard size="sm" variant="hover">
      <div className="flex items-center gap-2">
        <Link className="flex min-w-0 flex-1 items-center gap-3" params={{ draftId: id }} to="/create/$draftId">
          <span className="flex aspect-4/3 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/30 text-white/40">
            {preview ? <img alt="" className="size-full object-cover" src={preview} /> : <Sofa aria-hidden size={28} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-base font-semibold text-white">{name || t('create.unnamed')}</span>
            <span className="mt-1 flex flex-col items-start gap-0.5 text-base text-white/60">
              <GlassBadge className={cn('px-2 py-0', STATE_STYLES[state])}>{t(`create.state.${state}`)}</GlassBadge>
              {formatDate(changedAt)}
            </span>
          </span>
        </Link>
        <button aria-label={t('create.delete')} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-white/60 transition-all hover:bg-rose-500/20 hover:text-rose-400" type="button">
          <Trash2 aria-hidden size={18} />
        </button>
      </div>
    </GlassCard>
  );
}
