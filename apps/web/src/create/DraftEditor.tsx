import { Link } from '@tanstack/react-router';
import { ChevronLeft, DoorOpen, ImagePlus, Play, Share2, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { GlassButton } from '@/components/ui/glass-card';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';

import { ConnectionLink } from './ConnectionLink';
import { Conversation } from './Conversation';
import { placeDraft, refusalOf, useDraft } from './drafts';
import { INSTRUCTIONS, runTool } from './instructions';
import { KIND_PATHS } from './kinds';
import { PhotoPanel } from './PhotoPanel';
import { SubmitPanel } from './SubmitPanel';
import { useConversation } from './useConversation';
import { usePage } from './usePage';

/** On the bright picture of a draft, as dark as the music button on the scene. */
const ON_PICTURE = 'rgba(8, 10, 14, 0.62)';

export function DraftEditor({ draftId }: { draftId: string }) {
  const { user } = useAuth();
  return user && <Editor key={user.uid} draftId={draftId} uid={user.uid} />;
}

function Editor({ draftId, uid }: { draftId: string; uid: string }) {
  const { t } = useAppI18n();
  const { data: draft, error, mutate } = useDraft(draftId);
  const kind = draft?.kind === 'world' ? 'world' : 'room';
  const { frameRef, frame, page, unopened, reopen, run, addPhotos } = usePage(draft?.link);
  const talk = useConversation({ uid, draftId, instructions: draft && INSTRUCTIONS[kind] + draft.guide, tools: { run: runTool(kind, run) } });
  const { turns, ready, connection, working, say, stop } = talk;
  const [submitting, setSubmitting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const done = turns.filter((turn) => turn.from === 'step' && turn.ok).length;
  // The AI may have given the draft a name or a picture.
  useEffect(() => { if (done) void mutate(); }, [done, mutate]);
  // Without its page the AI can only wait, or pay for more tries.
  useEffect(() => { if (unopened && working) stop(); }, [unopened]);

  const enterName = t(`create.${kind}.try`);
  const enter = <OnPage Icon={kind === 'room' ? DoorOpen : Play} />;
  return (
    <div className="group absolute inset-0 mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 pt-[var(--mobile-overlay-top)] pb-[calc(0.75rem+var(--mobile-safe-bottom)+var(--keyboard-inset-bottom))]">
      <div className="flex items-center gap-1">
        <Link aria-label={t('create.back')} className="-ml-3 flex size-11 shrink-0 items-center justify-center text-white/80" to={draft ? KIND_PATHS[kind] : '/create'}><ChevronLeft aria-hidden className="text-white" size={24} /></Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-white">{draft && (draft.name || t('create.unnamed'))}</h1>
        <ConnectionLink connection={connection} />
      </div>

      <div className="relative min-h-20 flex-[5] overflow-hidden rounded-[20px] border border-white/15 bg-black/40 shadow-[0_18px_60px_rgba(0,0,0,0.26)]">
        {draft && <iframe key={frame} ref={frameRef} className="size-full" sandbox="allow-scripts" src={draft.link} title={t(`create.${kind}.page`)} />}
        {(draft ? unopened : error) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 px-4 text-center text-base text-white/80" role="alert">
            <p>{t(draft ? 'create.unopened' : refusalOf(error).error === 'not_found' ? 'create.gone' : 'create.openFailed')}</p>
            <GlassButton className="min-h-11 px-5" onClick={() => draft ? reopen() : void mutate()}>{t('common.retry')}</GlassButton>
          </div>
        )}
        {/* The keyboard of a phone leaves the page of the draft little height. */}
        {kind === 'world' && page && ready && connection && (
          <button aria-label={t('create.photos.title')} className="absolute top-2 right-2 pointer-coarse:group-has-[input:focus]:hidden" onClick={() => setChoosing(true)} type="button"><OnPage Icon={ImagePlus} /></button>
        )}
        {page && ready && (
          <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-between gap-2 pointer-coarse:group-has-[input:focus]:hidden [&>*]:pointer-events-auto">
            {(page.built || done > 0) && <button aria-label={t('create.share')} onClick={() => setSubmitting(true)} type="button"><OnPage Icon={Share2} /></button>}
            {page.trial ? <Link aria-label={enterName} className="ml-auto" search={{ [kind]: draftId }} to="/explore">{enter}</Link>
              // The panel says what is still missing.
              : (page.built || done > 0) && <button aria-label={enterName} className="ml-auto" onClick={() => setSubmitting(true)} type="button">{enter}</button>}
          </div>
        )}
      </div>

      {draft?.state === 'declined' && (
        <p className="text-base leading-6 text-white/85">
          {t('create.declined')}{' '}
          {draft.pullRequest && <a className="inline-block whitespace-nowrap !text-white underline" href={draft.pullRequest} rel="noreferrer" target="_blank">{t('create.declinedReason')}</a>}
        </p>
      )}

      <Conversation
        hello={page && t(`create.${kind}.${page.built ? 'lost' : 'hello'}`)}
        startOverHint={t(`create.${kind}.startOverHint`)}
        stepText={({ note }) => note || t(`create.${kind}.step`)}
        talk={talk}
      />

      {submitting && draft && (
        <SubmitPanel
          draft={draft}
          issues={page?.issues ?? []}
          onClose={() => setSubmitting(false)}
          onFix={(issues) => { setSubmitting(false); say(t(`create.${kind}.submit.say`), `Submitting this ${kind} was refused:\n${issues.join('\n')}`); }}
          onPlace={async (place) => { await placeDraft(draftId, place); await mutate(); }}
          onSubmitted={() => void mutate()}
        />
      )}
      {choosing && (
        <PhotoPanel
          onAdd={async (files) => {
            const { paths, error } = await addPhotos(files);
            if (error) return error;
            setChoosing(false);
            say(t('create.photos.say', { count: paths.length }), `The photos are ${paths.join(', ')}. Look at each and use all of them in the world.`);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}

function OnPage({ Icon }: { Icon: LucideIcon }) {
  return <LiquidGlass backgroundColor={ON_PICTURE} blurAmount={14}><Icon aria-hidden size={20} /></LiquidGlass>;
}
