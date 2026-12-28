import { Link } from '@tanstack/react-router';
import { Check, ChevronLeft, DoorOpen, Hammer, Loader2, Pause, RotateCcw, Share2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { ChatInput } from '@/components/ChatInput';
import { ChatHistoryGlassPanel } from '@/components/ChatHistoryGlassPanel';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { GlassButton } from '@/components/ui/glass-card';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';

import { currentConnection, readConnections } from './connection';
import { ConnectionLink } from './ConnectionLink';
import type { Turn } from './converse';
import { refusalOf, useDraft } from './drafts';
import { SubmitPanel } from './SubmitPanel';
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
  const connection = currentConnection(readConnections(uid));
  const { frameRef, frame, room, run } = useRoom();
  const { turns, ready, working, failure, unfinished, elsewhere, takeOver, say, goOn, stop, startOver } = useConversation({ uid, draftId, guide: draft?.guide, run });
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const endRef = useEnd(turns);
  const done = turns.filter((turn) => turn.from === 'step' && turn.ok).length;
  // The AI may have given the room a name or a picture.
  useEffect(() => { if (done) void mutate(); }, [done, mutate]);
  const busy = turns.some((turn) => turn.from === 'step' && turn.ok === undefined);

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
            <Link search={{ room: draftId }} state={{ fromCreate: true }} to="/explore">
              <LiquidGlass backgroundColor={ON_PICTURE} blurAmount={14} padding="10px 14px">
                <span className="flex items-center gap-2 text-base leading-6 text-white"><DoorOpen aria-hidden size={18} />{t('create.enter')}</span>
              </LiquidGlass>
            </Link>
          </div>
        )}
      </div>

      {draft?.state === 'declined' && (
        <p className="text-base leading-6 text-white/85">
          {t('create.declined')}
          {draft.pullRequest && <a className="ml-2 inline-block !text-white underline" href={draft.pullRequest} rel="noreferrer" target="_blank">{t('create.declinedReason')}</a>}
        </p>
      )}

      <div className="min-h-24 flex-[6]">
        <ChatHistoryGlassPanel>
          {ready && turns.length === 0 && room && <ChatBubble icon={<AiIcon />} message={{ id: 'hello', sender: t('create.ai'), content: t(room.built ? 'create.lost' : 'create.hello') }} />}
          {turns.map((turn) => <TurnLine key={turn.id} turn={turn} working={working} />)}
          {working && !busy && <StepLine icon={<Loader2 className="animate-spin text-amber-200/80" size={16} />} text={t('create.working')} />}
          {elsewhere && (
            <div className="flex flex-wrap items-center justify-end gap-3 text-base leading-6 text-white/85" role="status">
              <p className="min-w-40 flex-1">{t('create.elsewhere')}</p>
              <GlassButton className="min-h-11 px-4" onClick={takeOver}>{t('create.takeOver')}</GlassButton>
            </div>
          )}
          {unfinished && connection && (
            <div className="flex flex-wrap items-center justify-end gap-3 text-base leading-6 text-white/85" role="status">
              <p className="min-w-40 flex-1">
                {t(!failure ? 'create.unfinished' : failure === 'limit' ? 'create.limit' : `create.failure.${failure}`)}
                {failure === 'long' && ` ${t('create.startOverHint')}`}
              </p>
              <GlassButton className="min-h-11 px-4" onClick={failure === 'long' ? startOver : failure === 'limit' ? () => say(t('create.goOn')) : goOn}>
                {t(failure === 'long' ? 'create.startOver' : !failure || failure === 'limit' ? 'create.goOn' : 'common.retry')}
              </GlassButton>
            </div>
          )}
          <div ref={endRef} className="h-px" />
        </ChatHistoryGlassPanel>
      </div>

      <div className="pl-12 md:pl-0">
        <ChatInput
          bare
          bottomInset={false}
          disabled={!ready || !connection}
          onChange={setText}
          onSend={() => {
            say(text.trim());
            setText('');
            // Puts the keyboard of a phone away, because now the room changes.
            if (window.matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur();
          }}
          onStop={working && !text.trim() ? stop : undefined}
          placeholder={t(connection ? 'create.placeholder' : 'create.connectFirst')}
          value={text}
        />
      </div>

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

const AiIcon = () => <span className="flex size-full items-center justify-center text-white/75"><Hammer aria-hidden size={20} strokeWidth={1.8} /></span>;

function TurnLine({ turn, working }: { turn: Turn; working: boolean }) {
  const { t } = useAppI18n();
  if (turn.from !== 'step') return <ChatBubble icon={turn.from === 'ai' && <AiIcon />} message={{ id: turn.id, sender: turn.from === 'player' ? 'player' : t('create.ai'), content: turn.text }} />;
  const note = turn.note || t('create.step');
  if (turn.ok === undefined) return <StepLine icon={working ? <Loader2 className="animate-spin text-amber-200/80" size={16} /> : <Pause className="text-white/60" size={16} />} text={note} />;
  return turn.ok ? <StepLine icon={<Check className="text-emerald-300" size={16} />} text={note} />
    : <StepLine icon={<RotateCcw className="text-white/60" size={16} />} text={t('create.stepFailed', { note })} />;
}

function StepLine({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <p className="flex items-start gap-2 pl-[68px] text-base leading-6 text-white/85">
      <span aria-hidden className="mt-1 shrink-0">{icon}</span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </p>
  );
}

/** Keeps the newest line in sight, also when the keyboard makes the list small, unless the player has scrolled up. */
function useEnd(turns: Turn[]) {
  const endRef = useRef<HTMLDivElement>(null);
  const atEndRef = useRef(true);
  const last = turns.at(-1);
  const follow = () => { if (atEndRef.current) endRef.current!.scrollIntoView({ block: 'end' }); };
  useLayoutEffect(() => {
    const list = endRef.current!.parentElement!;
    const viewport = list.parentElement!;
    let top = viewport.scrollTop;
    const scrolled = () => {
      // This is heard late, and the list may have grown since. So only a way up leaves the end.
      if (viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 48) atEndRef.current = true;
      else if (viewport.scrollTop < top) atEndRef.current = false;
      top = viewport.scrollTop;
    };
    viewport.addEventListener('scroll', scrolled);
    const sizes = new ResizeObserver(follow);
    sizes.observe(viewport);
    sizes.observe(list);
    return () => { viewport.removeEventListener('scroll', scrolled); sizes.disconnect(); };
  }, []);
  // What the player says is always shown.
  useLayoutEffect(() => {
    if (last?.from !== 'player') return;
    atEndRef.current = true;
    follow();
  }, [last?.id, last?.from]);
  return endRef;
}
