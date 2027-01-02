import type { ListedCharacter } from '@anify/module-contract/character';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Check, ChevronRight, Hammer, Loader2 } from 'lucide-react';
import { useState } from 'react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { CharacterPortrait } from '@/components/ui/CharacterPortrait';
import { GlassButton, GlassCard, GlassContainer } from '@/components/ui/glass-card';
import { NameInitial } from '@/components/ui/WorldPicture';
import { usePublishedCharacters } from '@/hooks/useContacts';
import { KIND_PATHS } from '@/create/kinds';
import { useAppI18n } from '@/i18n/useAppI18n';
import { useCharacterStore } from '@/stores/characterStore';

export const Route = createFileRoute('/_game/characters')({
  component: CharactersPage,
});

/** Everybody whom players have published, to choose who stands on the home page. */
function CharactersPage() {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const { data: characters, error, mutate } = usePublishedCharacters(true);
  const activeId = useCharacterStore((state) => state.activeCharacterId);
  const setActiveCharacter = useCharacterStore((state) => state.setActiveCharacter);
  const [openId, setOpenId] = useState<string>();
  const open = characters?.find(({ id }) => id === openId);

  const choose = (id: string) => {
    setActiveCharacter(id);
    void navigate({ to: '/' });
  };

  return (
    <GlassContainer>
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <h1 className="text-xl font-semibold text-white">{t('characters.title')}</h1>
        <p className="text-base leading-6 text-white/75">{t('characters.intro')}</p>

        <Link className="flex items-center gap-4 rounded-xl border border-amber-300/50 bg-amber-500/25 p-4 backdrop-blur-xl transition hover:bg-amber-500/35" to={KIND_PATHS.character}>
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-amber-200/40 bg-amber-400/25 text-white"><Hammer aria-hidden size={24} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-semibold text-white">{t('characters.create')}</span>
            <span className="block text-base text-white/75">{t('characters.createHint')}</span>
          </span>
          <ChevronRight aria-hidden className="shrink-0 text-white/70" size={24} />
        </Link>

        {characters?.length ? (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
            {characters.map((character) => (
              <li key={character.id}><CharacterCard active={character.id === activeId} character={character} onOpen={() => setOpenId(character.id)} /></li>
            ))}
          </ul>
        ) : characters ? <GlassCard><p className="py-6 text-center text-base text-white/60">{t('characters.empty')}</p></GlassCard>
          : error ? (
            <GlassCard className="text-center">
              <p className="text-base text-white/70" role="alert">{t('characters.failed')}</p>
              <GlassButton className="mt-3 min-h-11 px-5" onClick={() => void mutate()}>{t('common.retry')}</GlassButton>
            </GlassCard>
          ) : <div className="flex justify-center py-12" role="status"><Loader2 aria-label={t('common.loading')} className="size-8 animate-spin text-white/50" /></div>}
      </div>

      {open && <CharacterDetail active={open.id === activeId} character={open} onChoose={() => choose(open.id)} onClose={() => setOpenId(undefined)} />}
    </GlassContainer>
  );
}

function Portrait({ character: { face, figure, name, portrait }, className }: { character: ListedCharacter; className: string }) {
  const { language } = useAppI18n();
  const initial = <NameInitial className="text-5xl" name={name[language]} />;
  return portrait ? <CharacterPortrait alt="" className={className} face={face} fallback={initial} figure={figure} src={portrait} /> : initial;
}

function CharacterCard({ active, character, onOpen }: { active: boolean; character: ListedCharacter; onOpen: () => void }) {
  const { language, t } = useAppI18n();
  return (
    <button
      className={`relative block aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-2xl border-2 bg-black/25 text-left backdrop-blur-md transition active:scale-[0.97] ${active ? 'border-pink-400/80' : 'border-white/20'}`}
      data-ui-feedback="glass"
      onClick={onOpen}
      type="button"
    >
      <Portrait character={character} className="min-h-full w-full" />
      {active && <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-pink-500"><Check aria-label={t('characters.active')} className="text-white" size={14} strokeWidth={3} /></span>}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent p-3 pt-8 text-base leading-6 text-white/80">
        <span className="block font-semibold break-words text-white">{character.name[language]}</span>
        <span className="line-clamp-2">{character.title[language]}</span>
        <span className="block truncate">{t('overlay.contacts.author', { name: character.author })}</span>
      </span>
    </button>
  );
}

function CharacterDetail({ active, character, onChoose, onClose }: { active: boolean; character: ListedCharacter; onChoose: () => void; onClose: () => void }) {
  const { language, t } = useAppI18n();
  return (
    <GameOverlayPanel fitContentHeight onClose={onClose} title={character.name[language]} widthClass="w-[90vw] max-w-[480px]">
      <div className="space-y-3 text-base leading-6 text-white/80">
        <div className="flex h-[34vh] items-center justify-center"><Portrait character={character} className="h-full" /></div>
        <p className="font-semibold text-white">{character.title[language]}</p>
        <p className="[overflow-wrap:anywhere]">{character.description[language]}</p>
        <p className="border-l-2 border-white/30 pl-3 [overflow-wrap:anywhere] italic">{character.greeting[language]}</p>
        <p className="[overflow-wrap:anywhere] text-white/60">{t('overlay.contacts.author', { name: character.author })}</p>
        {/* In reach on a small phone and under a long description. */}
        <div className="sticky -bottom-4 -mx-4 -mb-4 bg-black/50 p-4 backdrop-blur-md">
          <GlassButton className="min-h-11 w-full" onClick={onChoose}>{t(active ? 'characters.goToActive' : 'characters.choose')}</GlassButton>
        </div>
      </div>
    </GameOverlayPanel>
  );
}
