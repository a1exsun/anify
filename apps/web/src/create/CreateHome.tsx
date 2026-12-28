import { Link, useNavigate } from '@tanstack/react-router';
import { Loader2, Plus, Sofa, Trash2, UserRound } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { GlassBadge, GlassButton, GlassCard, GlassContainer } from '@/components/ui/glass-card';
import { WorldPicture } from '@/components/ui/WorldPicture';
import { useAuth } from '@/contexts/AuthContext';
import { formatDate } from '@/i18n/format';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';

import { currentConnection, readConnections } from './connection';
import { ConnectionLink } from './ConnectionLink';
import { forgetConversation } from './conversations';
import { beginDraft, deleteDraft, refusalOf, useDrafts, type ListedDraft } from './drafts';
import { endTrial } from './trial';

const STATE_STYLES: Record<ListedDraft['state'], string> = {
  draft: '',
  submitted: 'border-amber-300/40 bg-amber-400/15 text-amber-100',
  live: 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100',
  declined: 'border-red-300/40 bg-red-400/15 text-red-100',
};

export function CreateHome() {
  useEffect(endTrial, []);
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const { data: drafts, error, mutate } = useDrafts();
  const { user } = useAuth();
  const connection = user ? currentConnection(readConnections(user.uid)) : undefined;
  const [beginning, setBeginning] = useState<'room' | 'character'>();
  const [refusal, setRefusal] = useState<'too_many_drafts' | 'off' | 'other'>();
  const [deleteFailed, setDeleteFailed] = useState(false);

  async function begin(kind: 'room' | 'character') {
    if (beginning) return;
    setBeginning(kind);
    setRefusal(undefined);
    try {
      const { id } = await beginDraft(kind);
      await navigate({ to: '/create/$draftId', params: { draftId: id } });
    } catch (error) {
      const { error: code } = refusalOf(error);
      setRefusal(code === 'too_many_drafts' || code === 'off' ? code : 'other');
      setBeginning(undefined);
    }
  }

  async function remove({ id, kind, name, state }: ListedDraft) {
    if (!user || !window.confirm(t(`${kind === 'character' ? 'create.character' : 'create'}.${state === 'draft' ? 'deleteConfirm' : 'deleteSharedConfirm'}`, { name: name || t('create.unnamed') }))) return;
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
    <GlassContainer>
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-white">{t('create.title')}</h1>
          {connection && <ConnectionLink connection={connection} />}
        </div>
        <p className="text-base leading-6 text-white/75">{t('create.intro')}</p>

        {connection ? (
          <BeginCard busy={beginning === 'room'} disabled={Boolean(beginning)} hint={t('create.newRoomHint')} icon={<Plus aria-hidden size={24} />} onBegin={() => void begin('room')} title={t('create.newRoom')} />
        ) : (
          <GlassCard>
            <h2 className="text-lg font-semibold text-white">{t('create.connectTitle')}</h2>
            <p className="mt-1 text-base leading-6 text-white/70">{t('create.connectBody')}</p>
            <GlassButton className="mt-4 min-h-11 w-full" onClick={() => void navigate({ to: '/settings', search: { section: 'connection' } })}>{t('create.connect')}</GlassButton>
          </GlassCard>
        )}

        {/* A card can be filled in by hand, so it needs no connection. */}
        <BeginCard busy={beginning === 'character'} disabled={Boolean(beginning)} hint={t('create.character.newHint')} icon={<UserRound aria-hidden size={24} />} onBegin={() => void begin('character')} title={t('create.character.new')} />

        {refusal && <p className="text-base text-amber-200" role="alert">{t(`create.newFailed.${refusal}`)}</p>}

        <h2 className="pt-2 text-base font-medium text-white/75">{t('create.mine')}</h2>
        {deleteFailed && <p className="text-base text-amber-200" role="alert">{t('create.deleteFailed')}</p>}
        {drafts?.length ? drafts.map((draft) => <DraftCard key={draft.id} draft={draft} onDelete={() => void remove(draft)} />)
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

function BeginCard({ busy, disabled, hint, icon, onBegin, title }: { busy: boolean; disabled: boolean; hint: string; icon: ReactNode; onBegin: () => void; title: string }) {
  return (
    <GlassCard className="cursor-pointer" onClick={onBegin} variant="hover">
      <button className="flex w-full items-center gap-4 py-2 text-left" disabled={disabled} type="button">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white">{busy ? <Loader2 aria-hidden className="animate-spin" size={24} /> : icon}</span>
        <span className="min-w-0">
          <span className="block text-lg font-semibold text-white">{title}</span>
          <span className="block text-base text-white/60">{hint}</span>
        </span>
      </button>
    </GlassCard>
  );
}

function DraftCard({ draft: { id, kind, name, changedAt, preview, state }, onDelete }: { draft: ListedDraft; onDelete: () => void }) {
  const { t } = useAppI18n();
  const content = (
    <>
      <span className="flex aspect-4/3 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/30 text-white/40">
        <WorldPicture alt="" className={cn('size-full object-cover', kind === 'character' && 'object-top')} fallback={kind === 'character' ? <UserRound aria-hidden size={28} /> : <Sofa aria-hidden size={28} />} src={preview} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-base font-semibold text-white">{name || t('create.unnamed')}</span>
        <span className="mt-1 flex flex-col items-start gap-0.5 text-base text-white/60">
          <GlassBadge className={cn('px-2 py-0', STATE_STYLES[state])}>{t(`create.state.${state}`)}</GlassBadge>
          {kind === 'world' ? t('create.world') : formatDate(changedAt)}
        </span>
      </span>
    </>
  );
  return (
    <GlassCard size="sm" variant="hover">
      <div className="flex items-center gap-2">
        {kind !== 'world'
          ? <Link className="flex min-w-0 flex-1 items-center gap-3" params={{ draftId: id }} to="/create/$draftId">{content}</Link>
          : <div className="flex min-w-0 flex-1 items-center gap-3">{content}</div>}
        <button aria-label={t('create.delete')} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-white/60 transition-all hover:bg-rose-500/20 hover:text-rose-400" onClick={onDelete} type="button">
          <Trash2 aria-hidden size={18} />
        </button>
      </div>
    </GlassCard>
  );
}
