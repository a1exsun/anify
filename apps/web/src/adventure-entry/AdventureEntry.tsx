import { isDraftWorld } from '@anify/module-contract/trial';
import { useLocation, useRouter } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import useSWR from 'swr';

import { useWorld } from '@/contexts/WorldContext';
import { draftSearch } from '@/explore-ue/draft';
import { useSave } from '@/hooks/useSave';
import { loadWorldMetadata } from '@/lib/adapters/WebDataProvider';
import { listContacts } from '@/lib/contacts';
import { getActiveAdventure, getPaintingState } from '@/lib/remote-save-v2';
import { allowOpening, paintingActions } from './painting';
import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { CharacterPortrait } from '@/components/ui/CharacterPortrait';
import { NameInitial, WorldPicture } from '@/components/ui/WorldPicture';
import { useAppI18n } from '@/i18n/useAppI18n';
import { resolveAssetUrl } from '@/lib/resolveAssetUrl';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './styles';
import { clearAdventureEntryError, useAdventureEntry } from './useAdventureEntry';
import { useDestinations } from './useDestinations';

function Choice({ checked, children, group, id, onSelect }: {
  checked: boolean;
  children: ReactNode;
  group: string;
  id: string;
  onSelect: () => void;
}) {
  return (
    <label className="relative block cursor-pointer" data-testid={`adventure-entry-${group}-${id}`}>
      <input checked={checked} className="peer sr-only" name={`adventure-entry-${group}`} onChange={onSelect} type="radio" value={id} />
      <span className="flex min-h-14 items-center gap-3 rounded-xl border border-white/15 bg-black/20 p-3 transition hover:bg-white/10 peer-checked:border-amber-300 peer-checked:bg-amber-400/20 peer-focus-visible:outline-2 peer-focus-visible:outline-amber-200">
        {children}
      </span>
    </label>
  );
}

function ChoiceText({ name, description, note }: { name: string; description: string; note?: string }) {
  return (
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <span className="block text-base font-semibold text-white">{name}</span>
      {note && <span className="block truncate text-base leading-6 text-white/70">{note}</span>}
      <span className="line-clamp-3 text-base leading-6 text-white/70">{description}</span>
    </span>
  );
}

/** Formal selector of a world and of the character who comes along, mounted by the `adventure:worlds` point. `onLeave` takes the place of `onClose` when the player closes it without a choice. */
export function AdventureEntry({ onClose, onLeave = onClose }: { onClose: () => void; onLeave?: () => void }) {
  const { t, language } = useAppI18n();
  const router = useRouter();
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  // The page of an adventure has the ID of its world under the same name.
  const draftId = useLocation({ select: ({ pathname, search }) => pathname === '/explore' ? draftSearch(search).world : undefined });
  const { currentWorld } = useWorld();
  const { worlds, draft, characters, loading, busy, error, enter, leave, retry, startPrologue } = useAdventureEntry(draftId);
  const { save, record } = useSave();
  const actions = save && paintingActions(save, getPaintingState());
  const own = useDestinations(save);
  const destination = actions?.destination;
  const active = getActiveAdventure();
  const begin = () => {
    if (!record) return;
    void startPrologue().then((sessionId) => {
      if (!mountedRef.current || router.state.location.pathname !== '/explore') return;
      allowOpening(record.uid, sessionId);
      onClose();
      void router.navigate({ to: '/intro' });
    }, () => undefined);
  };
  // Until the player chooses another world, the draft of the link is chosen, also after it has changed.
  const [otherWorldId, setWorldId] = useState<string | null>(null);
  const worldId = otherWorldId ?? draft?.id;
  const [characterId, setCharacterId] = useState<string | null>(null);
  const world = worlds.find(({ id }) => id === worldId);
  useEffect(clearAdventureEntryError, []);
  // Another draft, or the next version of this one, ends the trial that is running.
  const replaces = !!draft && !!active && isDraftWorld(active.worldId) && active.worldId !== draft.id;
  const choosing = replaces || (!active && !!actions?.canSwitch);
  // Only for the order and the names, so a world that cannot be read says nothing here.
  const { data: chosen } = useSWR(choosing && worldId ? ['people', worldId, language] : null, () => loadWorldMetadata(worldId!), { revalidateOnFocus: false });
  const people = useMemo(() => {
    const contacts = listContacts(chosen?.characters ?? [], characters, language);
    return [...contacts.world.filter(({ offline }) => !offline), ...contacts.published].map((contact) => ({
      ...contact, id: contact.characterId!, description: characters?.find(({ id }) => id === contact.characterId)?.description[language] ?? '',
    }));
  }, [characters, chosen, language]);
  const companion = characters && people.find(({ id }) => id === characterId);

  // The hook publishes every failure through `error`, so handlers only continue on success.
  const start = (target: { worldId: string; characterId: string }) => {
    void enter(target).then(() => {
      if (router.state.location.pathname !== '/adventure') void router.navigate({ to: '/adventure' });
      // Switching saves remounts the page, so the host that passed `onClose` may already be gone.
      if (mountedRef.current) onClose();
    }, () => undefined);
  };
  const goOn = (areaId: string) => {
    void own.go(areaId).then((entered) => {
      if (!entered || !mountedRef.current) return;
      onClose();
      void router.navigate({ to: '/adventure' });
    });
  };
  return (
    <GameOverlayPanel closeOnBackdropClick={false} onClose={onLeave} title={t('adventureEntry.title')} widthClass="w-[95vw] max-w-[640px]">
      {/* The selector scrolls itself below the title bar. */}
      <div
        aria-busy={loading}
        className="-m-1 max-h-[calc(min(75vh,100dvh-var(--mobile-overlay-top)-var(--mobile-overlay-bottom))-6rem)] space-y-6 overflow-y-auto overscroll-contain p-1 text-white"
        data-testid="adventure-entry"
      >
        {error && (
          <div className="space-y-3 rounded-xl border border-red-300/40 bg-red-950/60 p-4" role="alert">
            <p className="text-base leading-6 text-red-100 [overflow-wrap:anywhere]">{error}</p>
            <button className={SECONDARY_BUTTON} data-testid="adventure-entry-retry" disabled={loading} onClick={retry} type="button">
              {t('common.retry')}
            </button>
          </div>
        )}
        {loading && (
          <p className="flex items-center gap-2 text-base text-white/75" role="status">
            <Loader2 aria-hidden className="animate-spin" size={18} />
            {t('common.loading')}
          </p>
        )}

        {draft === null && (
          <p className="rounded-xl border border-amber-200/40 bg-amber-950/60 p-4 text-base leading-6 text-amber-100" data-testid="adventure-entry-draft-missing" role="alert">
            {t('adventureEntry.draftMissing')}
          </p>
        )}
        {draft && !loading && !choosing && active?.worldId !== draft.id && (
          <p className="text-base leading-6 text-amber-100 [overflow-wrap:anywhere]" data-testid="adventure-entry-draft-waiting">
            {t('adventureEntry.draftWaiting', { world: draft.name })}
          </p>
        )}
        {destination && (
          <button className={PRIMARY_BUTTON} data-testid="adventure-entry-continue" disabled={busy} onClick={() => {
            onClose();
            void router.navigate({ to: destination });
          }} type="button">
            {t(destination === '/battle' ? 'adventureEntry.continueBattle' : 'adventureEntry.continue')}
          </button>
        )}
        {actions?.canStart && !active && (
          <button className={PRIMARY_BUTTON} data-testid="adventure-entry-prologue" disabled={busy} onClick={begin} type="button">
            {t('adventureEntry.prologue')}
          </button>
        )}
        {actions?.canContinue && !active && own.destinations.length > 0 && (
          <section className="space-y-3" data-testid="adventure-entry-own">
            <h2 className="text-lg font-semibold">{t('adventureEntry.own')}</h2>
            <p className="text-base leading-6 text-white/70 [overflow-wrap:anywhere]">{t('adventureEntry.ownHint', { area: own.town!.name })}</p>
            {own.refusal && <p className="text-base leading-6 text-red-200" role="alert">{own.refusal}</p>}
            {own.destinations.map((area) => (
              <button key={area.id} className={PRIMARY_BUTTON} data-testid={`adventure-entry-own-${area.id}`} disabled={loading || own.entering} onClick={() => goOn(area.id)} type="button">
                {area.name}
              </button>
            ))}
          </section>
        )}
        {active && actions?.canLeave && (
          <section className="space-y-4" data-testid="adventure-entry-active">
            <p className="text-base leading-7 [overflow-wrap:anywhere]">
              {t('adventureEntry.active', {
                world: worlds.find(({ id }) => id === active.worldId)?.name
                  ?? (currentWorld?.world.id === active.worldId ? currentWorld.world.name
                    : isDraftWorld(active.worldId) ? t('adventureEntry.draftWorld') : active.worldId),
                companion: save!.companion!.name,
              })}
            </p>
            <button className={SECONDARY_BUTTON} data-testid="adventure-entry-leave" disabled={loading} onClick={() => void leave().catch(() => undefined)} type="button">
              {t('adventureEntry.leave')}
            </button>
            {!replaces && <p className="text-base leading-6 text-white/70">{t('adventureEntry.leaveHint')}</p>}
          </section>
        )}
        {choosing && (
          <>
            <fieldset className="space-y-3">
              <legend className="mb-3 text-lg font-semibold">{t('adventureEntry.worlds')}</legend>
              <p className="text-base leading-6 text-white/70">{t('adventureEntry.worldsHint')}</p>
              {worlds.map((item) => (
                <Choice key={item.id} checked={item.id === worldId} group="world" id={item.id} onSelect={() => setWorldId(item.id === draft?.id ? null : item.id)}>
                  <WorldPicture alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" loading="lazy" src={resolveAssetUrl(item.coverImage)} />
                  <ChoiceText description={item.description} name={item.name} />
                </Choice>
              ))}
              {worlds.length === 0 && !loading && !error && (
                <p className="text-base leading-6 text-white/70" data-testid="adventure-entry-worlds-empty">{t('adventureEntry.worldsEmpty')}</p>
              )}
            </fieldset>

            <fieldset className="min-w-0 space-y-3">
              <legend className="mb-3 text-lg font-semibold">{t('adventureEntry.companions')}</legend>
              {characters && people.map(({ id, name, description, author, portrait, face, figure }) => (
                <Choice key={id} checked={id === characterId} group="character" id={id} onSelect={() => setCharacterId(id)}>
                  <span className="w-14 shrink-0 overflow-hidden rounded-full border border-white/20 bg-white/10">
                    {portrait
                      ? <CharacterPortrait alt="" face={face} fallback={<NameInitial name={name} />} figure={figure} show="head" src={portrait} />
                      : <NameInitial className="aspect-square" name={name} />}
                  </span>
                  <ChoiceText description={description} name={name} note={author && t('overlay.contacts.author', { name: author })} />
                </Choice>
              ))}
              {characters?.length === 0 && (
                <p className="text-base leading-6 text-white/70" data-testid="adventure-entry-characters-empty">{t('adventureEntry.companionsEmpty')}</p>
              )}
            </fieldset>

            {/* Also without a trial that is running: Engine does not say whether an earlier one left a save. */}
            {draft && worldId === draft.id && (
              <p className="text-base leading-6 text-amber-100" data-testid="adventure-entry-draft-replaces">{t('adventureEntry.draftReplaces')}</p>
            )}
            <button
              className={PRIMARY_BUTTON}
              data-testid="adventure-entry-enter"
              disabled={loading || own.entering || !world || !companion}
              onClick={() => world && companion && start({ worldId: world.id, characterId: companion.id })}
              type="button"
            >
              {t('adventureEntry.enter')}
            </button>
          </>
        )}
      </div>
    </GameOverlayPanel>
  );
}
