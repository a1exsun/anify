import type { DraftCharacter } from '@anify/module-contract/character';
import { Link } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { SettingsToggle } from '@/components/settings';
import { CharacterPortrait } from '@/components/ui/CharacterPortrait';
import { GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

import { limitOf, megabytes, PAIRS, type Field } from './character';
import { readConnections } from './connection';
import { FaceBox } from './FaceBox';
import { pictureConnection } from './image';
import { PROVIDERS } from './providers';
import type { CharacterCard } from './useCharacter';

const FIELD = 'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-base text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-white/20';

/** The whole card, where the player changes every field and the portrait by hand. */
export function CharacterPanel({ uid, card, character, wish, onWish, onClose }: {
  uid: string;
  card: CharacterCard;
  character: DraftCharacter;
  /** What the player wants to have drawn. It stays with the page when the panel closes. */
  wish: string;
  onWish: (wish: string) => void;
  onClose: () => void;
}) {
  const { t } = useAppI18n();
  const field = (name: Field, value: string, rows?: number) => {
    const problem = card.refused[name];
    return (
      <CardField
        key={name}
        error={problem && t(problem === 'elsewhere' || problem === 'long' ? `create.character.${problem}` : `create.character.submit.problem.${problem}`, { max: limitOf(name), count: value.length })}
        hint={name === 'id' || name === 'age' || name === 'persona' ? t(`create.character.hint.${name}`) : undefined}
        label={t(`create.character.field.${name}`)}
        lang={name.split('.')[1]}
        numeric={name === 'age'}
        onChange={(next) => card.change({ [name]: name !== 'age' ? next : next ? Number(next) : null })}
        rows={rows}
        value={value}
      />
    );
  };

  return (
    <GameOverlayPanel onClose={onClose} title={t('create.character.card')} widthClass="w-[94vw] max-w-[560px]">
      <div className="space-y-5 text-base leading-6 text-white/80">
        <SaveState card={card} />
        <Portrait card={card} character={character} onWish={onWish} uid={uid} wish={wish} />
        <Model card={card} />
        {PAIRS.slice(0, 2).map((name) => (['zh', 'en'] as const).map((language) => field(`${name}.${language}`, character[name][language])))}
        {field('age', character.age?.toString() ?? '')}
        <SettingsToggle description={t('create.character.hint.adult')} label={t('create.character.field.adult')} onChange={(adult) => card.change({ adult })} value={character.adult ?? false} />
        {PAIRS.slice(2).map((name) => (['zh', 'en'] as const).map((language) => field(`${name}.${language}`, character[name][language], 3)))}
        {field('persona', character.persona, 10)}
        {field('id', character.id)}
      </div>
    </GameOverlayPanel>
  );
}

function CardField({ label, hint, error, lang, value, rows, numeric, onChange }: {
  label: string;
  hint?: string;
  error?: string;
  lang?: string;
  value: string;
  /** More than one line of text. */
  rows?: number;
  numeric: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const shared = { id, lang, value, 'aria-describedby': `${id}-note`, 'aria-invalid': error ? true : undefined };
  return (
    <div>
      <label className="mb-2 block text-white" htmlFor={id}>{label}</label>
      {rows ? <textarea {...shared} className={FIELD} onChange={({ target }) => onChange(target.value)} rows={rows} />
        : (
          <input
            {...shared}
            autoCapitalize="none"
            autoComplete="off"
            className={FIELD}
            inputMode={numeric ? 'numeric' : undefined}
            maxLength={numeric ? 5 : undefined}
            onChange={({ target }) => onChange(numeric ? target.value.replace(/\D/g, '') : target.value)}
            type="text"
          />
        )}
      <div id={`${id}-note`}>
        {error ? <p className="mt-2 text-amber-200" role="alert">{error}</p> : hint && <p className="mt-2 text-white/50">{hint}</p>}
      </div>
    </div>
  );
}

/** Says when something the player changed is not saved, with a way to try again. */
export function SaveState({ card: { failure, saving, saveAgain } }: { card: CharacterCard }) {
  const { t } = useAppI18n();
  return failure && (
    <div className="flex flex-wrap items-center justify-between gap-3 text-base leading-6 text-amber-200" role="alert">
      <p className="min-w-40 flex-1">{t(`create.character.unsaved.${failure}`)}</p>
      {failure !== 'gone' && <GlassButton className="min-h-11 px-4" disabled={saving} onClick={saveAgain}>{t('create.character.saveAgain')}</GlassButton>}
    </div>
  );
}

/** Where a portrait comes from: drawn from the words of the player, or chosen on this device. The AI in the conversation draws too. */
function Portrait({ uid, card: { card, change, choose, deletePortrait, exchangePortrait, draw, drawing, notice, stopDrawing }, character, wish, onWish }: { uid: string; card: CharacterCard; character: DraftCharacter; wish: string; onWish: (wish: string) => void }) {
  const { t } = useAppI18n();
  const id = useId();
  const [framing, setFraming] = useState(false);
  const connections = readConnections(uid);
  const artist = pictureConnection(connections);
  const src = card?.portrait;
  const { face, figure } = character;

  return (
    <section aria-label={t('create.character.portrait.title')} className="space-y-3">
      {src && (framing ? <FaceBox face={face} figure={figure} onChange={(next) => change({ face: next })} src={src} />
        : <div className="flex justify-center overflow-hidden rounded-xl bg-black/30 py-3"><CharacterPortrait alt={t('create.character.portrait.title')} className="h-64 shrink-0" face={face} figure={figure} src={src} /></div>)}
      {src && (
        <div className="flex flex-wrap items-center gap-3">
          <CharacterPortrait alt={t('create.character.portrait.head')} className="w-14 shrink-0 rounded-full border border-white/20 bg-white/10" face={face} figure={figure} show="head" src={src} />
          <GlassButton className="min-h-11 px-4" onClick={() => setFraming(!framing)} variant="secondary">{t(framing ? 'create.character.portrait.framed' : 'create.character.portrait.frame')}</GlassButton>
          {exchangePortrait && <GlassButton className="min-h-11 px-4" disabled={drawing} onClick={() => { setFraming(false); exchangePortrait(); }} variant="secondary">{t('create.character.portrait.exchange')}</GlassButton>}
          <GlassButton className="min-h-11 px-4" disabled={drawing} onClick={() => { setFraming(false); deletePortrait(); }} variant="secondary">{t('create.character.portrait.delete')}</GlassButton>
        </div>
      )}
      {notice && <p className="text-amber-200" role="alert">{notice}</p>}

      <label className="block text-white" htmlFor={id}>{t('create.character.portrait.wish')}</label>
      <textarea className={FIELD} id={id} onChange={({ target }) => onWish(target.value)} placeholder={t('create.character.portrait.wishHint')} rows={3} value={wish} />
      <p className="text-white/60 [overflow-wrap:anywhere]">
        {artist ? t('create.character.portrait.artist', { name: `${artist.using === 'custom' ? new URL(artist.baseUrl).host : PROVIDERS[artist.using].name} · ${artist.model}` }) : t('create.character.portrait.noConnection')}
        {' '}
        <Link className="inline-block !text-white underline" search={{ section: 'connection' }} to="/settings">{t(artist ? 'create.character.portrait.changeArtist' : 'create.connect')}</Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {drawing ? (
          <>
            <p className="flex items-center gap-2 text-white" role="status"><Loader2 aria-hidden className="animate-spin" size={18} />{t('create.character.portrait.drawing')}</p>
            <GlassButton className="min-h-11 px-4" onClick={stopDrawing} variant="secondary">{t('create.character.portrait.stop')}</GlassButton>
          </>
        ) : (
          <>
            <GlassButton className="min-h-11 px-4 disabled:opacity-40" disabled={!artist || !wish.trim()} onClick={() => { setFraming(false); draw(wish); }}>{t('create.character.portrait.draw')}</GlassButton>
            <FileButton accept="image/webp" label={t('create.character.portrait.choose')} onChoose={(file) => { setFraming(false); choose(file); }} />
          </>
        )}
      </div>
    </section>
  );
}

function FileButton({ accept, label, onChoose }: { accept: string; label: string; onChoose: (file: File) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center rounded-lg border border-white/20 bg-white/10 px-4 font-medium text-white focus-within:ring-2 focus-within:ring-white/40 hover:bg-white/20">
      {label}
      <input
        accept={accept}
        className="sr-only"
        onChange={({ target }) => {
          const [file] = target.files!;
          // The same file can be chosen again.
          target.value = '';
          if (file) onChoose(file);
        }}
        type="file"
      />
    </label>
  );
}

/** The 3D model, which a character may go without. It is not drawn here. */
function Model({ card: { card, chooseModel, deleteModel, failure, modelProblems, newModel } }: { card: CharacterCard }) {
  const { t } = useAppI18n();
  const size = card?.model ?? null;
  return (
    <section aria-label={t('create.character.model.title')} className="space-y-3">
      <h2 className="text-white">{t('create.character.model.title')}</h2>
      {newModel && !failure ? <p className="flex items-center gap-2 text-white [overflow-wrap:anywhere]" role="status"><Loader2 aria-hidden className="shrink-0 animate-spin" size={18} />{t('create.character.model.saving', { name: (newModel as File).name })}</p>
        : size !== null && <p className="text-white">{t('create.character.model.there', { size: megabytes(size) })}</p>}
      {modelProblems?.map((problem) => <p key={problem} className="text-amber-200" role="alert">{t(`create.character.model.problem.${problem}`)}</p>)}
      <p className="text-white/60">{t('create.character.model.hint')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <FileButton accept=".glb,model/gltf-binary" label={t(size === null ? 'create.character.model.choose' : 'create.character.model.replace')} onChoose={chooseModel} />
        {size !== null && <GlassButton className="min-h-11 px-4" onClick={deleteModel} variant="secondary">{t('create.character.model.delete')}</GlassButton>}
      </div>
    </section>
  );
}
