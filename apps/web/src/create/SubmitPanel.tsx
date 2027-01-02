import { BUILDINGS, type Place } from '@anify/module-contract/place';
import { useEffect, useRef, useState } from 'react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { SettingsInput, SettingsToggle } from '@/components/settings';
import { CharacterPortrait } from '@/components/ui/CharacterPortrait';
import { GlassButton } from '@/components/ui/glass-card';
import { WorldPicture } from '@/components/ui/WorldPicture';
import { useAppI18n } from '@/i18n/useAppI18n';

import { cardProblemsOf, megabytes, PAIRS, type Card } from './character';
import { refusalOf, submitDraft, useTakenApartments, useTexts, type Draft } from './drafts';
import { KIND_ICONS } from './kinds';
import { problemsOf } from './page';
import { PlacePicker } from './PlacePicker';

const FAILURES = ['author', 'too_many_open', 'busy', 'no_repository', 'off', 'stale'] as const;
const TAKEN = {
  room: 'The id in room.json belongs to a room of somebody else. Choose another id.',
  world: 'The worldId belongs to a world of somebody else. Choose another one, also for metadata.world.id in both languages and for the realm with the same id.',
  character: 'The id belongs to a character of somebody else. Choose another id.',
};

interface SubmitPanelProps {
  draft: Draft;
  /** Of a character, whose texts become public with it. */
  card?: Card;
  /** Reads the card anew. */
  onStale?: () => void;
  /** What the draft still lacks. */
  issues: string[];
  onClose: () => void;
  /** Tells the AI what is missing. */
  onFix?: (issues: string[]) => void;
  /** Lets the player fill in what is missing. */
  onEdit?: () => void;
  /** Keeps another place for a room. */
  onPlace?: (place: Place) => Promise<void>;
  onSubmitted: () => void;
}

/** Only the player hands a draft over: the AI has no tool for it. */
export function SubmitPanel({ draft, card, issues: known, onStale, onClose, onFix, onEdit, onPlace, onSubmitted }: SubmitPanelProps) {
  const { t, language } = useAppI18n();
  const { kind } = draft;
  const Icon = KIND_ICONS[kind];
  const { data: texts, error: unread, mutate } = useTexts(draft);
  const [author, setAuthor] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);
  const [issues, setIssues] = useState(known);
  const [failure, setFailure] = useState<typeof FAILURES[number] | 'other'>();
  const [placing, setPlacing] = useState<'asked' | 'taken'>();
  const [result, setResult] = useState<Pick<Draft, 'state' | 'pullRequest'>>();

  const { version } = card ?? texts ?? {};
  const readRef = useRef(version);
  // The player agreed to publish what was here before.
  useEffect(() => {
    if (readRef.current !== undefined && version !== readRef.current) {
      setAgreed(false);
      setIssues(known);
      setFailure('stale');
    }
    readRef.current = version;
  }, [version]);

  async function submit() {
    setSending(true);
    setFailure(undefined);
    try {
      setResult(await submitDraft(draft.id, author.trim(), version!));
      onSubmitted();
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal.error === 'issues') setIssues(refusal.issues ?? []);
      else if (refusal.error === 'id_taken') setIssues([TAKEN[kind]]);
      else if (refusal.error === 'unit_taken') setPlacing('taken');
      else if (refusal.error === 'stale') {
        setAgreed(false);
        setFailure('stale');
        if (onStale) onStale(); else await mutate();
      } else setFailure(FAILURES.find((code) => code === refusal.error) ?? 'other');
    }
    setSending(false);
  }

  return (
    <GameOverlayPanel fitContentHeight onClose={onClose} title={t('create.submit.title')} widthClass="w-[92vw] max-w-[460px]">
      <div className="space-y-4 text-base leading-6 text-white/80">
        {result ? (
          <>
            <p role="status">{t(`create.${kind}.submit.${result.pullRequest ? 'sent' : 'same'}`)}</p>
            <div className="flex items-center justify-end gap-4">
              {result.pullRequest && <a className="min-h-11 content-center text-white underline" href={result.pullRequest} rel="noreferrer" target="_blank">{t('create.submit.progress')}</a>}
              <GlassButton className="min-h-11 px-4" onClick={onClose}>{t('common.close')}</GlassButton>
            </div>
          </>
        ) : issues.length > 0 ? (
          <>
            <p>{t('create.submit.notYet')}</p>
            <ul className="list-disc space-y-1 pl-5 text-white">
              {(issues[0] === TAKEN[kind] ? [t(`create.${kind}.submit.problem.id_taken`)]
                : kind === 'character' ? cardProblemsOf(issues).map((problem) => t(`create.character.submit.problem.${problem}`))
                  : problemsOf(kind, issues).map((problem) => t(`create.${kind}.submit.problem.${problem}`))).map((problem) => <li key={problem}>{problem}</li>)}
            </ul>
            <div className="flex flex-wrap justify-end gap-3">
              <GlassButton className="min-h-11 px-4" onClick={onClose} variant="secondary">{t('common.cancel')}</GlassButton>
              {onEdit && <GlassButton className="min-h-11 px-4" onClick={onEdit}>{t('create.character.submit.edit')}</GlassButton>}
              {onFix && <GlassButton className="min-h-11 px-4" onClick={() => onFix(issues)}>{t('create.submit.fix')}</GlassButton>}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              {card ? card.portrait && <CharacterPortrait alt="" className="w-20 shrink-0 rounded-full border border-white/20 bg-white/10" face={card.character.face} figure={card.character.figure} show="head" src={card.portrait} />
                : (
                  <span className="flex aspect-4/3 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/30 text-white/40">
                    <WorldPicture alt="" className="size-full object-cover" fallback={<Icon aria-hidden size={28} />} src={draft.preview} />
                  </span>
                )}
              <p className="min-w-0 text-lg font-semibold text-white">{card ? card.character.name[language] : draft.name}</p>
            </div>
            <p>{t(`create.${kind}.submit.body`)}</p>
            {typeof card?.model === 'number' && <p>{t('create.character.submit.model', { size: megabytes(card.model) })}</p>}
            {card && <ul className="list-disc space-y-1 pl-5 text-white">{(['adult', 'invented', 'own'] as const).map((rule) => <li key={rule}>{t(`create.character.submit.rule.${rule}`)}</li>)}</ul>}
            {card ? <PublicCard character={card.character} /> : texts ? (
              <dl className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3">
                {(['zh', 'en'] as const).map((language) => (
                  <div key={language} lang={language}>
                    <dt className="font-semibold text-white [overflow-wrap:anywhere]">{texts.name[language]}</dt>
                    <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{texts.description[language]}</dd>
                  </div>
                ))}
              </dl>
            ) : unread ? (
              <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
                <p>{t('create.submit.unread')}</p>
                <GlassButton className="min-h-11 px-4" onClick={() => void mutate()} variant="secondary">{t('common.retry')}</GlassButton>
              </div>
            ) : <p role="status">{t('common.loading')}</p>}
            {kind === 'room' && onPlace && texts && <PlaceOfRoom key={placing} choosing={placing} onChoose={setPlacing} onPlace={onPlace} place={draft.place} room={texts.id} />}
            {/* Not before the texts, which would push it from under the finger. */}
            {(card || texts) && (
              <>
                <SettingsInput error={failure && t(`create.submit.failed.${failure}`)} label={t('create.submit.author')} onChange={setAuthor} placeholder={t('create.submit.authorHint')} value={author} />
                <SettingsToggle label={t(`create.${kind}.submit.agree`)} onChange={setAgreed} value={agreed} />
              </>
            )}
            <div className="flex justify-end gap-3">
              <GlassButton className="min-h-11 px-4" onClick={onClose} variant="secondary">{t('common.cancel')}</GlassButton>
              <GlassButton className="min-h-11 px-4 disabled:opacity-40" disabled={!(card || texts) || (kind === 'room' && (!draft.place || Boolean(placing))) || !agreed || !author.trim() || sending} onClick={() => void submit()}>{t(sending ? 'create.submit.sending' : 'create.submit.send')}</GlassButton>
            </div>
          </>
        )}
      </div>
    </GameOverlayPanel>
  );
}

/** Where a room stands, and the choice of another place, which Studio keeps at once. */
function PlaceOfRoom({ place, room, choosing = place ? undefined : 'asked', onChoose, onPlace }: {
  place: Place | null;
  room?: string;
  choosing?: 'asked' | 'taken';
  onChoose: (choosing?: 'asked') => void;
  onPlace: (place: Place) => Promise<void>;
}) {
  const { t, language } = useAppI18n();
  const { mutate: readTaken } = useTakenApartments();
  const [next, setNext] = useState(place ?? undefined);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const choiceRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (choosing !== 'taken') return;
    void readTaken();
    // The player pressed the button far below it.
    choiceRef.current!.scrollIntoView({ block: 'start' });
  }, [choosing, readTaken]);

  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      await onPlace(next!);
      onChoose(undefined);
    } catch {
      setFailed(true);
    }
    setSaving(false);
  }

  if (!choosing) return (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0"><span className="block text-white/60">{t('create.place.label')}</span><span className="text-white">{place!.type === 'apartment' ? `${BUILDINGS[place!.building].name[language]} ${place!.unit}` : t(`create.place.${place!.type}.name`)}</span></p>
      <GlassButton className="min-h-11 shrink-0 px-4" onClick={() => onChoose('asked')} variant="secondary">{t('create.place.change')}</GlassButton>
    </div>
  );
  return (
    <section ref={choiceRef} className="space-y-3">
      <h3 className="font-semibold text-white">{t('create.place.title')}</h3>
      {choosing === 'taken' && <p className="text-amber-200" role="alert">{t('create.place.lost')}</p>}
      <PlacePicker onChange={setNext} room={room} value={next} />
      {failed && <p className="text-amber-200" role="alert">{t('create.place.unsaved')}</p>}
      <GlassButton className="min-h-11 w-full disabled:opacity-40" disabled={!next || saving || (choosing === 'taken' && next === place)} onClick={() => void save()}>{t('create.place.save')}</GlassButton>
    </section>
  );
}

/** Everything that becomes public with a character, also the text that players otherwise never see. */
function PublicCard({ character }: { character: Card['character'] }) {
  const { t } = useAppI18n();
  const entries = [
    // First, so that nobody has to scroll to it.
    { name: 'adult' as const, language: undefined, text: t(`create.character.submit.r18.${character.adult ? 'on' : 'off'}`) },
    ...PAIRS.flatMap((name) => (['zh', 'en'] as const).map((language) => ({ name: `${name}.${language}` as const, language, text: character[name][language] }))),
    { name: 'age' as const, language: undefined, text: String(character.age) },
    { name: 'persona' as const, language: undefined, text: character.persona },
  ];
  return (
    <dl className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-3" tabIndex={0}>
      {entries.map(({ name, language, text }) => (
        <div key={name}>
          <dt className="text-white/60">{t(`create.character.field.${name}`)}</dt>
          <dd className="whitespace-pre-line text-white [overflow-wrap:anywhere]" lang={language}>{text}</dd>
        </div>
      ))}
    </dl>
  );
}
