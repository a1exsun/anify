import { Link } from '@tanstack/react-router';
import { ChevronLeft, DoorOpen, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { GlassButton } from '@/components/ui/glass-card';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';

import { ConnectionLink } from './ConnectionLink';
import { Conversation } from './Conversation';
import { refusalOf, useDraft } from './drafts';
import { INSTRUCTIONS, runTool } from './instructions';
import { SubmitPanel } from './SubmitPanel';
import { beginTrial } from './trial';
import { useConversation } from './useConversation';
import { useRoom } from './useRoom';

/** On the bright picture of a room, as dark as the music button on the scene. */
const ON_PICTURE = 'rgba(8, 10, 14, 0.62)';

export function RoomEditor({ draftId }: { draftId: string }) {
  const { user } = useAuth();
  return user && <Editor key={user.uid} draftId={draftId} uid={user.uid} />;
}

function Editor({ draftId, uid }: { draftId: string; uid: string }) {
  const { t } = useAppI18n();
  const { data, error, mutate } = useDraft(draftId);
  const draft = data?.kind === 'room' ? data : undefined;
  const { frameRef, frame, room, run } = useRoom();
  const talk = useConversation({ uid, draftId, instructions: draft && INSTRUCTIONS + draft.guide, tools: { run: runTool(run) } });
  const { turns, ready, connection, say } = talk;
  const [submitting, setSubmitting] = useState(false);
  const done = turns.filter((turn) => turn.from === 'step' && turn.ok).length;
  // The AI may have given the room a name or a picture.
  useEffect(() => { if (done) void mutate(); }, [done, mutate]);

  return (
    <div className="group absolute inset-0 mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 pt-[var(--mobile-overlay-top)] pb-[calc(0.75rem+var(--mobile-safe-bottom)+var(--keyboard-inset-bottom))]">
      <div className="flex items-center gap-1">
        <Link aria-label={t('create.back')} className="-ml-3 flex size-11 shrink-0 items-center justify-center text-white/80" to="/create"><ChevronLeft aria-hidden className="text-white" size={24} /></Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-white">{draft && (draft.name || t('create.unnamed'))}</h1>
        <ConnectionLink connection={connection} />
      </div>

      <div className="relative min-h-20 flex-[5] overflow-hidden rounded-[20px] border border-white/15 bg-black/40 shadow-[0_18px_60px_rgba(0,0,0,0.26)]">
        {draft ? <iframe key={frame} ref={frameRef} className="size-full" sandbox="allow-scripts" src={draft.link} title={t('create.room')} />
          : (error || data) && (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-base text-white/80" role="alert">
              <p>{t(data || refusalOf(error).error === 'not_found' ? 'create.gone' : 'create.openFailed')}</p>
              <GlassButton className="min-h-11 px-5" onClick={() => void mutate()}>{t('common.retry')}</GlassButton>
            </div>
          )}
        {draft && ready && (room?.built || done > 0) && (
          // The keyboard of a phone leaves the room little height.
          <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-between gap-2 whitespace-nowrap pointer-coarse:group-has-[input:focus]:hidden [&>*]:pointer-events-auto">
            <button onClick={() => setSubmitting(true)} type="button">
              <LiquidGlass backgroundColor={ON_PICTURE} blurAmount={14} padding="10px 14px">
                <span className="flex items-center gap-2 text-base leading-6 text-white"><Share2 aria-hidden size={18} />{t('create.share')}</span>
              </LiquidGlass>
            </button>
            <Link onClick={() => beginTrial(draftId)} search={{ room: draftId }} to="/explore">
              <LiquidGlass backgroundColor={ON_PICTURE} blurAmount={14} padding="10px 14px">
                <span className="flex items-center gap-2 text-base leading-6 text-white"><DoorOpen aria-hidden size={18} />{t('create.enter')}</span>
              </LiquidGlass>
            </Link>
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
        hello={room && t(room.built ? 'create.lost' : 'create.hello')}
        startOverHint={t('create.startOverHint')}
        stepText={({ note }) => note || t('create.step')}
        talk={talk}
      />

      {submitting && draft && (
        <SubmitPanel
          draft={draft}
          issues={room?.issues ?? []}
          onClose={() => setSubmitting(false)}
          onFix={(issues) => { setSubmitting(false); say(t('create.submit.say'), `Submitting this room was refused:\n${issues.join('\n')}`); }}
          onSubmitted={() => void mutate()}
        />
      )}
    </div>
  );
}
