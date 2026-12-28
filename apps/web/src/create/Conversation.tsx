import { Check, Hammer, Loader2, Pause, RotateCcw } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { ChatInput } from '@/components/ChatInput';
import { ChatHistoryGlassPanel } from '@/components/ChatHistoryGlassPanel';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

import { ManageUsage, PlanLine } from './ChatGPT';
import type { Turn } from './converse';
import type { Talk } from './useConversation';

interface ConversationProps {
  /** From useConversation, which the page around needs too. */
  talk: Talk;
  /** What the AI says while nothing has been said. Missing until that is known. */
  hello?: string;
  /** What stays when the player begins the conversation anew. */
  startOverHint: string;
  /** A step in words of the player. The note comes from the AI and can be empty. */
  stepText: (step: Extract<Turn, { from: 'step' }>) => string;
}

/** The lower half of every page for creating: the conversation and its input. It takes the height that the page leaves. */
export function Conversation({ talk, hello, startOverHint, stepText }: ConversationProps) {
  const { t } = useAppI18n();
  const { connection, turns, ready, working, failure, unfinished, elsewhere, takeOver, say, goOn, stop, startOver } = talk;
  const [text, setText] = useState('');
  const endRef = useEnd(turns);
  const busy = turns.some((turn) => turn.from === 'step' && turn.ok === undefined);

  return (
    <>
      <div className="min-h-24 flex-[6]">
        <ChatHistoryGlassPanel>
          {ready && turns.length === 0 && hello && <ChatBubble icon={<AiIcon />} message={{ id: 'hello', sender: t('create.ai'), content: hello }} />}
          {turns.map((turn) => <TurnLine key={turn.id} stepText={stepText} turn={turn} working={working} />)}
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
                {failure === 'long' && ` ${startOverHint}`}
              </p>
              {failure === 'usage' && <ManageUsage className="min-h-11 content-center px-4" />}
              <GlassButton className="min-h-11 px-4" variant={failure === 'usage' ? 'secondary' : 'primary'} onClick={failure === 'long' ? startOver : failure === 'limit' ? () => say(t('create.goOn')) : goOn}>
                {t(failure === 'long' ? 'create.startOver' : !failure || failure === 'limit' ? 'create.goOn' : 'common.retry')}
              </GlassButton>
            </div>
          )}
          <div ref={endRef} className="h-px" />
        </ChatHistoryGlassPanel>
      </div>

      <div className="pl-12 md:pl-0">
        {connection?.kind === 'chatgpt' && <PlanLine />}
        <ChatInput
          bare
          bottomInset={false}
          disabled={!ready || !connection}
          onChange={setText}
          onSend={() => {
            say(text.trim());
            setText('');
            // Puts the keyboard of a phone away, because now the draft changes.
            if (window.matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur();
          }}
          onStop={working && !text.trim() ? stop : undefined}
          placeholder={t(connection ? 'create.placeholder' : 'create.connectFirst')}
          value={text}
        />
      </div>
    </>
  );
}

const AiIcon = () => <span className="flex size-full items-center justify-center text-white/75"><Hammer aria-hidden size={20} strokeWidth={1.8} /></span>;

function TurnLine({ stepText, turn, working }: { stepText: ConversationProps['stepText']; turn: Turn; working: boolean }) {
  const { t } = useAppI18n();
  if (turn.from !== 'step') return <ChatBubble icon={turn.from === 'ai' && <AiIcon />} message={{ id: turn.id, sender: turn.from === 'player' ? 'player' : t('create.ai'), content: turn.text }} />;
  const note = stepText(turn);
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
