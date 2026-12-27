import { useState } from 'react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { SettingsToggle } from '@/components/settings';
import { GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { Draft } from './drafts';
import { fakeProblems } from './fake';

const AUTHOR_LIMIT = 80;

/** Only the player hands a room over: the AI has no tool for it. */
export function SubmitPanel({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { t } = useAppI18n();
  const [author, setAuthor] = useState('');
  const [agreed, setAgreed] = useState(false);
  const problems = fakeProblems();

  return (
    <GameOverlayPanel fitContentHeight onClose={onClose} title={t('create.submit.title')} widthClass="w-[92vw] max-w-[460px]">
      {problems.length > 0 ? (
        <div className="space-y-4 text-base leading-6 text-white/80">
          <p>{t('create.submit.notYet')}</p>
          <ul className="list-disc space-y-1 pl-5 text-white">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
          <div className="flex justify-end gap-3">
            <GlassButton className="min-h-11 px-4" onClick={onClose} variant="secondary">{t('common.cancel')}</GlassButton>
            <GlassButton className="min-h-11 px-4" onClick={onClose}>{t('create.submit.fix')}</GlassButton>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-base leading-6 text-white/80">
          <div className="flex items-center gap-3">
            {draft.preview && <img alt="" className="aspect-4/3 w-24 shrink-0 rounded-lg border border-white/10 object-cover" src={draft.preview} />}
            <p className="min-w-0 text-lg font-semibold text-white">{draft.name}</p>
          </div>
          <p>{t('create.submit.body')}</p>
          <label className="block">
            <span className="mb-2 block text-white">{t('create.submit.author')}</span>
            <input
              autoComplete="off"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-base text-white placeholder:text-white/40 focus:ring-2 focus:ring-white/20 focus:outline-none"
              maxLength={AUTHOR_LIMIT}
              onChange={(event) => setAuthor(event.target.value)}
              placeholder={t('create.submit.authorHint')}
              value={author}
            />
          </label>
          <SettingsToggle label={t('create.submit.agree')} onChange={setAgreed} value={agreed} />
          <div className="flex justify-end gap-3">
            <GlassButton className="min-h-11 px-4" onClick={onClose} variant="secondary">{t('common.cancel')}</GlassButton>
            <GlassButton className="min-h-11 px-4 disabled:opacity-40" disabled={!agreed || !author.trim()} onClick={onClose}>{t('create.submit.send')}</GlassButton>
          </div>
        </div>
      )}
    </GameOverlayPanel>
  );
}
