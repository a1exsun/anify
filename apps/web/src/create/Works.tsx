import { Link } from '@tanstack/react-router';
import { Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { GlassBadge, GlassButton, GlassCard } from '@/components/ui/glass-card';
import { WorldPicture } from '@/components/ui/WorldPicture';
import { useAuth } from '@/contexts/AuthContext';
import { formatDate } from '@/i18n/format';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';

import { forgetConversation } from './conversations';
import { deleteDraft, refusalOf, useDrafts, type ListedDraft } from './drafts';
import { KIND_ICONS } from './kinds';

const STATE_STYLES: Record<ListedDraft['state'], string> = {
  draft: '',
  submitted: 'border-amber-300/40 bg-amber-400/15 text-amber-100',
  live: 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100',
  declined: 'border-red-300/40 bg-red-400/15 text-red-100',
};

/** What the player has made, of one kind or of all. */
export function Works({ kind }: { kind?: ListedDraft['kind'] }) {
  const { t } = useAppI18n();
  const { user } = useAuth();
  const { data: drafts, error, mutate } = useDrafts();
  const [deleteFailed, setDeleteFailed] = useState(false);
  const works = drafts?.filter((draft) => !kind || draft.kind === kind);

  async function remove({ id, kind, name, state }: ListedDraft) {
    if (!user || !window.confirm(t(`create.${kind}.${state === 'draft' ? 'deleteConfirm' : 'deleteSharedConfirm'}`, { name: name || t('create.unnamed') }))) return;
    setDeleteFailed(false);
    try {
      await deleteDraft(id);
    } catch (error) {
      // Another device may have been faster.
      if (refusalOf(error).error !== 'not_found') return setDeleteFailed(true);
    }
    await Promise.all([forgetConversation(user.uid, id).catch(() => undefined), mutate()]);
  }

  return (
    <>
      <h2 className="pt-2 text-base font-medium text-white/75">{t('create.mine')}</h2>
      {deleteFailed && <p className="text-base text-amber-200" role="alert">{t('create.deleteFailed')}</p>}
      {works?.length ? works.map((draft) => <DraftCard key={draft.id} draft={draft} onDelete={() => void remove(draft)} />)
        : error ? (
          <GlassCard className="text-center">
            <p className="text-base text-white/70" role="alert">{t('create.listFailed')}</p>
            <GlassButton className="mt-3 min-h-11 px-5" onClick={() => void mutate()}>{t('common.retry')}</GlassButton>
          </GlassCard>
        ) : works ? <GlassCard><p className="py-6 text-center text-base text-white/60">{t('create.empty')}</p></GlassCard>
          : <div className="flex justify-center py-12" role="status"><Loader2 aria-label={t('common.loading')} className="size-8 animate-spin text-white/50" /></div>}
    </>
  );
}

function DraftCard({ draft: { id, kind, name, changedAt, preview, state, place }, onDelete }: { draft: ListedDraft; onDelete: () => void }) {
  const { t } = useAppI18n();
  const Icon = KIND_ICONS[kind];
  const content = (
    <>
      <span className="flex aspect-4/3 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/30 text-white/40">
        <WorldPicture alt="" className={cn('size-full object-cover', kind === 'character' && 'object-top')} fallback={<Icon aria-hidden size={28} />} src={preview} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-base font-semibold text-white">{name || t('create.unnamed')}</span>
        <span className="mt-1 flex flex-col items-start gap-0.5 text-base text-white/60">
          <span className="flex flex-wrap gap-1">
            <GlassBadge className={cn('px-2 py-0', STATE_STYLES[state])}>{t(`create.state.${state}`)}</GlassBadge>
            {place && <GlassBadge className="px-2 py-0">{t(`create.place.${place.type}.name`)}{place.type === 'apartment' && ` ${place.unit}`}</GlassBadge>}
          </span>
          {formatDate(changedAt)}
        </span>
      </span>
    </>
  );
  return (
    <GlassCard size="sm" variant="hover">
      <div className="flex items-center gap-2">
        <Link className="flex min-w-0 flex-1 items-center gap-3" params={{ draftId: id }} to="/create/$draftId">{content}</Link>
        <button aria-label={t('create.delete')} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-white/60 transition-all hover:bg-rose-500/20 hover:text-rose-400" onClick={onDelete} type="button">
          <Trash2 aria-hidden size={18} />
        </button>
      </div>
    </GlassCard>
  );
}
