import { Link, useBlocker } from '@tanstack/react-router';
import { ChevronLeft, Loader2, MessageCircle, Share2 } from 'lucide-react';
import { useState } from 'react';

import { CharacterPortrait } from '@/components/ui/CharacterPortrait';
import { GlassButton } from '@/components/ui/glass-card';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { NameInitial } from '@/components/ui/WorldPicture';
import { useAuth } from '@/contexts/AuthContext';
import { useTryCharacter } from '@/hooks/useTryCharacter';
import { useAppI18n } from '@/i18n/useAppI18n';

import { CharacterPanel, SaveState } from './CharacterPanel';
import { CHARACTER_INSTRUCTIONS } from './character-tools';
import { ConnectionLink } from './ConnectionLink';
import { Conversation } from './Conversation';
import { refusalOf, useDraft } from './drafts';
import { SubmitPanel } from './SubmitPanel';
import { useCharacter } from './useCharacter';
import { useConversation } from './useConversation';

export function CharacterEditor({ draftId }: { draftId: string }) {
  const { user } = useAuth();
  return user && <Editor key={user.uid} draftId={draftId} uid={user.uid} />;
}

function Editor({ draftId, uid }: { draftId: string; uid: string }) {
  const { t, language } = useAppI18n();
  const { data: draft, mutate } = useDraft(draftId);
  const card = useCharacter(uid, draftId);
  const { card: saved, character, drawing, failure, isUnsaved } = card;
  const talk = useConversation({ uid, draftId, instructions: draft && saved && CHARACTER_INSTRUCTIONS + draft.guide, tools: card.tools });
  const { ready, connection, say } = talk;
  const [open, setOpen] = useState<'card' | 'submit'>();
  const [wish, setWish] = useState('');
  const tryCharacter = useTryCharacter();
  // What waits for its turn is saved on leaving, but not what Studio refused.
  useBlocker({
    shouldBlockFn: () => (Boolean(failure) || Object.keys(card.refused).length > 0) && failure !== 'gone' && !window.confirm(t('create.character.leave')),
    enableBeforeUnload: isUnsaved && failure !== 'gone',
  });

  const text = (pair: { zh: string; en: string }) => pair[language] || pair.zh || pair.en;
  const name = character && (text(character.name) || t('create.unnamed'));

  /** Goes on only with what Studio has. A field that it refused is explained on the card. */
  const afterSaving = (next: () => void) => void card.flush().then((isSaved) => isSaved ? next() : setOpen('card'), () => undefined);

  return (
    <div className="group absolute inset-0 mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 pt-[var(--mobile-overlay-top)] pb-[calc(0.75rem+var(--mobile-safe-bottom)+var(--keyboard-inset-bottom))]">
      <div className="flex items-center gap-1">
        <Link aria-label={t('create.back')} className="-ml-3 flex size-11 shrink-0 items-center justify-center text-white/80" to="/create"><ChevronLeft aria-hidden className="text-white" size={24} /></Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-white">{name}</h1>
        <ConnectionLink connection={connection} />
      </div>

      {/* On a phone on its side, the card stands beside the conversation, away from the button for the music. */}
      <div className="contents [@media_(orientation:landscape)_and_(max-height:500px)]:flex [@media_(orientation:landscape)_and_(max-height:500px)]:min-h-0 [@media_(orientation:landscape)_and_(max-height:500px)]:flex-1 [@media_(orientation:landscape)_and_(max-height:500px)]:flex-row-reverse [@media_(orientation:landscape)_and_(max-height:500px)]:gap-3">
        <div className="flex min-h-20 min-w-0 flex-[5] flex-col overflow-hidden rounded-[20px] border border-white/15 bg-black/40 shadow-[0_18px_60px_rgba(0,0,0,0.26)]">
          {saved && character ? (
            <>
              <button aria-label={t('create.character.open')} className="flex min-h-0 flex-1 text-left" onClick={() => setOpen('card')} type="button">
                <span className="relative flex w-[40%] shrink-0 items-end justify-center overflow-hidden pt-2">
                  {saved.portrait ? <CharacterPortrait alt={t('create.character.portrait.title')} className="h-full shrink-0" face={character.face} figure={character.figure} src={saved.portrait} />
                    : <span className="m-auto size-20 rounded-full border border-white/20 bg-white/10"><NameInitial name={text(character.name)} /></span>}
                  {drawing && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white"><Loader2 aria-hidden className="animate-spin" size={28} /></span>}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 overflow-y-auto p-3 text-base leading-6 text-white/80 [overflow-wrap:anywhere]">
                  <span className="font-semibold text-white">{name}</span>
                  {text(character.title) && <span className="text-white/90">{text(character.title)}</span>}
                  {character.age !== null && <span>{t('create.character.years', { age: character.age })}</span>}
                  <span className="whitespace-pre-line">{text(character.description) || t('create.character.byHand')}</span>
                </span>
              </button>
              {ready && saved.version > 0 && (
                // The keyboard of a phone leaves the card little height.
                <div className="flex justify-between gap-2 whitespace-nowrap p-2 pt-0 pointer-coarse:group-has-[input:focus]:hidden">
                  <button onClick={() => afterSaving(() => setOpen('submit'))} type="button">
                    <LiquidGlass blurAmount={14} padding="10px 14px">
                      <span className="flex items-center gap-2 text-base leading-6 text-white"><Share2 aria-hidden size={18} />{t('create.share')}</span>
                    </LiquidGlass>
                  </button>
                  {saved.trial && (
                    <button onClick={() => afterSaving(() => void tryCharacter(draftId))} type="button">
                      <LiquidGlass blurAmount={14} padding="10px 14px">
                        <span className="flex items-center gap-2 text-base leading-6 text-white"><MessageCircle aria-hidden size={18} />{t('create.character.try')}</span>
                      </LiquidGlass>
                    </button>
                  )}
                </div>
              )}
            </>
          ) : card.error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-base text-white/80" role="alert">
              <p>{t(refusalOf(card.error).error === 'not_found' ? 'create.gone' : 'create.openFailed')}</p>
              <GlassButton className="min-h-11 px-5" onClick={card.reload}>{t('common.retry')}</GlassButton>
            </div>
          ) : <Loader2 aria-label={t('common.loading')} className="m-auto animate-spin text-white/50" role="status" size={28} />}
        </div>

        <div className="contents [@media_(orientation:landscape)_and_(max-height:500px)]:flex [@media_(orientation:landscape)_and_(max-height:500px)]:min-w-0 [@media_(orientation:landscape)_and_(max-height:500px)]:flex-[6] [@media_(orientation:landscape)_and_(max-height:500px)]:flex-col [@media_(orientation:landscape)_and_(max-height:500px)]:gap-2">
          {open !== 'card' && <SaveState card={card} />}
          {open !== 'card' && drawing && <p className="text-base leading-6 text-white/85" role="status">{t('create.character.portrait.drawing')}</p>}
          {open !== 'card' && card.notice && <p className="text-base leading-6 text-amber-200" role="alert">{card.notice}</p>}
          {draft?.state === 'declined' && (
            <p className="text-base leading-6 text-white/85">
              {t('create.declined')}
              {draft.pullRequest && <a className="ml-2 inline-block !text-white underline" href={draft.pullRequest} rel="noreferrer" target="_blank">{t('create.declinedReason')}</a>}
            </p>
          )}

          <Conversation
            hello={saved && t(!connection ? 'create.character.alone' : saved.version > 0 ? 'create.character.lost' : 'create.character.hello')}
            startOverHint={t('create.character.startOverHint')}
            stepText={({ tool }) => t(tool === 'draw_portrait' ? 'create.character.step.draw' : 'create.character.step.edit')}
            talk={{ ...talk, stop: () => { card.stopAi(); talk.stop(); }, say: (words, detail) => say(words, [card.news(), detail].filter(Boolean).join('\n\n') || undefined) }}
          />
        </div>
      </div>

      {open === 'card' && character && <CharacterPanel card={card} character={character} onClose={() => setOpen(undefined)} onWish={setWish} uid={uid} wish={wish} />}
      {open === 'submit' && draft && saved && (
        <SubmitPanel
          card={saved}
          draft={draft}
          issues={saved.issues}
          onClose={() => setOpen(undefined)}
          onEdit={() => setOpen('card')}
          onFix={connection && ((issues) => { setOpen(undefined); say(t('create.character.submit.say'), [card.news(), `Submitting this character was refused:\n${issues.join('\n')}`].filter(Boolean).join('\n\n')); })}
          onStale={card.reload}
          onSubmitted={() => void mutate()}
        />
      )}
    </div>
  );
}
