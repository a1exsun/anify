import { Link } from '@tanstack/react-router';
import { Check, ChevronLeft, DoorOpen, Loader2, Share2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { ChatInput } from '@/components/ChatInput';
import { ChatHistoryGlassPanel } from '@/components/ChatHistoryGlassPanel';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAppI18n } from '@/i18n/useAppI18n';

import { ConnectionLink } from './ConnectionLink';
import { useDraft } from './drafts';
import { fakeConnection, fakeTurns } from './fake';
import { SubmitPanel } from './SubmitPanel';

export type Turn =
  | { id: string; from: 'player' | 'ai'; text: string }
  | { id: string; from: 'step'; text: string; done: boolean };

/** On the bright picture of a room, as dark as the music button on the scene. */
const ON_PICTURE = 'rgba(8, 10, 14, 0.62)';

export function RoomEditor({ draftId }: { draftId: string }) {
  const { t } = useAppI18n();
  const { data: draft } = useDraft(draftId);
  const [turns] = useState(fakeTurns);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const working = turns.some((turn) => turn.from === 'step' && !turn.done);
  useLayoutEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [turns]);

  return (
    <div className="group absolute inset-0 mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 pt-[var(--mobile-overlay-top)] pb-[calc(0.75rem+var(--mobile-safe-bottom)+var(--keyboard-inset-bottom))]">
      <div className="flex items-center gap-1">
        <Link aria-label={t('create.back')} className="-ml-3 flex size-11 shrink-0 items-center justify-center text-white/80" to="/create"><ChevronLeft aria-hidden className="text-white" size={24} /></Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-white">{draft && (draft.name || t('create.unnamed'))}</h1>
        <ConnectionLink name={fakeConnection()} />
      </div>

      <div className="relative min-h-20 flex-[5] overflow-hidden rounded-[20px] border border-white/15 bg-black/40 shadow-[0_18px_60px_rgba(0,0,0,0.26)]">
        {draft && <iframe className="size-full" sandbox="allow-scripts" src={draft.link} title={t('create.room')} />}
        {/* The keyboard of a phone leaves the room little height. */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-between gap-2 whitespace-nowrap pointer-coarse:group-has-[input:focus]:hidden [&>*]:pointer-events-auto">
          <button onClick={() => setSubmitting(true)} type="button">
            <LiquidGlass backgroundColor={ON_PICTURE} blurAmount={14} padding="10px 14px">
              <span className="flex items-center gap-2 text-base leading-6 text-white"><Share2 aria-hidden size={18} />{t('create.share')}</span>
            </LiquidGlass>
          </button>
          <Link search={{ room: draftId }} to="/explore">
            <LiquidGlass backgroundColor={ON_PICTURE} blurAmount={14} padding="10px 14px">
              <span className="flex items-center gap-2 text-base leading-6 text-white"><DoorOpen aria-hidden size={18} />{t('create.enter')}</span>
            </LiquidGlass>
          </Link>
        </div>
      </div>

      <div className="min-h-24 flex-[6]">
        <ChatHistoryGlassPanel>
          {turns.map((turn) => turn.from === 'step' ? (
            <p key={turn.id} className="flex items-start gap-2 pl-[68px] text-base leading-6 text-white/85">
              {turn.done ? <Check aria-hidden className="mt-1 shrink-0 text-emerald-300" size={16} /> : <Loader2 aria-hidden className="mt-1 shrink-0 animate-spin text-amber-200/80" size={16} />}
              <span className="min-w-0 [overflow-wrap:anywhere]">{turn.text}</span>
            </p>
          ) : <ChatBubble key={turn.id} message={{ id: turn.id, sender: turn.from === 'player' ? 'player' : t('create.ai'), content: turn.text }} />)}
          <div ref={endRef} />
        </ChatHistoryGlassPanel>
      </div>

      <div className="pl-12 md:pl-0">
        <ChatInput bare bottomInset={false} onChange={setText} onSend={() => setText('')} onStop={working && !text.trim() ? () => undefined : undefined} placeholder={t('create.placeholder')} value={text} />
      </div>

      {submitting && draft && <SubmitPanel draft={draft} onClose={() => setSubmitting(false)} />}
    </div>
  );
}
