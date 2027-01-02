import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BookUser, Heart, MessageCircle, PencilLine, Phone, RotateCw, Shirt, Sparkles, Star, X } from "lucide-react";

import { ContactsModal } from "@/components/ContactsModal";
import { OutfitModal } from "@/components/OutfitModal";
import { CharacterChatTranscript } from "@/components/CharacterChatTranscript";
import { ChatPanelLayout } from "@/components/ChatPanelLayout";
import { CharacterModel } from "@/components/ui/CharacterModel";
import { CharacterPortrait } from "@/components/ui/CharacterPortrait";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { WorldPicture } from "@/components/ui/WorldPicture";
import { useChatMode } from "@/contexts/ChatModeContext";
import { useGameData } from "@/contexts/GameDataContext";
import { useCurrentWorld } from "@/contexts/WorldContext";
import { useCharacterStore } from "@/stores/characterStore";
import { characterPortraitOptions, selectedCharacterPortrait } from "@/lib/characterPortraits";
import { useOutfitStore } from "@/stores/outfitStore";
import { useDrafts } from "@/create/drafts";
import { useSave } from "@/hooks/useSave";
import { useAppI18n } from "@/i18n/useAppI18n";
import { isMobileDevice } from "@/lib/deviceDetect";
import { cn } from "@/lib/utils";

type SearchParams = {
  mode?: "voice" | "chat";
};

export const Route = createFileRoute("/")({
  component: Dashboard,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    mode: search.mode === "voice" ? "voice" : search.mode === "chat" ? "chat" : undefined,
  }),
});

function Dashboard() {
  const { t } = useAppI18n();
  const { setChatMode, chatMode } = useChatMode();
  const { mode } = Route.useSearch();
  const isMobileLaunchDevice = isMobileDevice();
  const [showContacts, setShowContacts] = useState(false);
  const [showOutfits, setShowOutfits] = useState(false);
  const { messages, earlier, chatHistoryLoading: isHistoryLoading, chatReady, contact, draftGone, draftRenewed, readContactAgain } = useGameData();
  const { data: drafts } = useDrafts(!!contact?.draftId);
  const draft = drafts?.find(({ id }) => id === contact?.draftId);
  const setActiveCharacter = useCharacterStore((state) => state.setActiveCharacter);
  const [showDraftGone, setShowDraftGone] = useState(false);
  const currentWorld = useCurrentWorld();
  const { getEquippedOutfitId } = useOutfitStore();
  // The world names its outfits after the person there.
  const outfitOwner = contact?.person?.id ?? contact?.key;
  const equippedOutfitId = outfitOwner ? getEquippedOutfitId(outfitOwner) : undefined;

  useEffect(() => {
    if (!draftGone) return;
    setActiveCharacter(null);
    setShowDraftGone(true);
    setShowContacts(true);
  }, [draftGone, setActiveCharacter]);

  // Track whether URL mode has been processed to avoid overriding manual mode changes
  const processedModeRef = useRef<string | undefined>(undefined);

  // Auto-trigger chat mode based on URL params (only on initial load or when mode param changes)
  useEffect(() => {
    // Skip if we've already processed this mode value
    if (processedModeRef.current === mode) return;

    if (mode === "voice" && chatMode !== "voice") {
      setChatMode("voice");
      processedModeRef.current = mode;
    } else if (mode === "chat" && chatMode !== "text") {
      setChatMode("text");
      processedModeRef.current = mode;
    } else if (mode) {
      // Mode matches current state, mark as processed
      processedModeRef.current = mode;
    }
  }, [mode, chatMode, setChatMode]);

  const enterTextMode = () => {
    setChatMode("text");
  };

  const enterVoiceMode = () => {
    setChatMode("voice");
  };

  // Normal mode menu items
  const normalModeMenuItems: Array<{ key: string; icon: typeof BookUser; label: string; action: () => void; id?: string }> = [
    { key: "contacts", icon: BookUser, label: t("home.menu.contacts"), action: () => setShowContacts(true) },
    { key: "outfit", icon: Shirt, label: t("home.menu.outfit"), action: () => setShowOutfits(true) },
    { key: "dialogue", icon: MessageCircle, label: t("home.menu.dialogue"), action: enterTextMode },
    { key: "voice", icon: Phone, label: t("home.menu.voiceCall"), action: enterVoiceMode, id: "voice-call-button" },
  ];

  // Voice mode menu items
  const voiceModeMenuItems: Array<{ key: string; icon: typeof BookUser; label: string; action: () => void; id?: string }> = [
    { key: "contacts", icon: BookUser, label: t("home.menu.contacts"), action: () => setShowContacts(true) },
    { key: "outfit", icon: Shirt, label: t("home.menu.outfit"), action: () => setShowOutfits(true) },
    { key: "dialogue", icon: MessageCircle, label: t("home.menu.dialogue"), action: enterTextMode },
    { key: "close", icon: X, label: t("home.menu.close"), action: () => setChatMode("off") },
  ];

  // Text/Chat mode menu items
  const textModeMenuItems: Array<{ key: string; icon: typeof BookUser; label: string; action: () => void; id?: string }> = [
    { key: "contacts", icon: BookUser, label: t("home.menu.contacts"), action: () => setShowContacts(true) },
    { key: "outfit", icon: Shirt, label: t("home.menu.outfit"), action: () => setShowOutfits(true) },
    { key: "voice", icon: Phone, label: t("home.menu.voiceCall"), action: enterVoiceMode },
    { key: "close", icon: X, label: t("home.menu.close"), action: () => setChatMode("off") },
  ];

  const baseMenuItems = chatMode === "voice" ? voiceModeMenuItems : chatMode === "text" ? textModeMenuItems : normalModeMenuItems;
  const scopedMenuItems = chatMode === "off" ? normalModeMenuItems.filter((item) => !(isMobileLaunchDevice && item.key === "voice")) : baseMenuItems;

  // Character data from store (with fallbacks)
  const characterName = contact?.name ?? t(readContactAgain ? "home.unreadCharacter" : "home.unselectedCharacter");
  const person = contact?.person;
  const portraitOptions = characterPortraitOptions(
    contact && { id: person?.id ?? contact.key, live2d: person?.live2d, portrait: contact.portrait },
    person ? currentWorld?.outfits ?? [] : [],
    t("overlay.outfit.defaultName"),
    person?.portrait === contact?.portrait ? undefined : person?.portrait,
  );
  const portrait = selectedCharacterPortrait(portraitOptions, equippedOutfitId);
  const picture = portrait && !portrait.id && contact?.figure
    ? <CharacterPortrait alt={t("home.characterImageAlt")} className="h-full" face={contact.face} figure={contact.figure} src={portrait.imageUrl} />
    : <WorldPicture alt={t("home.characterImageAlt")} src={portrait?.imageUrl} />;
  // An outfit is only a picture, so it takes the place of the model when the player puts it on.
  const model = portrait?.id ? null : contact?.model;
  const poster = (
    // Somebody with a model stands on the ground.
    <div className={cn("character-wrapper", model && "animate-none!")}>
      {model ? <CharacterModel alt={t("home.characterImageAlt")} key={model} src={model}>{picture}</CharacterModel> : picture}
    </div>
  );
  const affection = person ? currentWorld?.characterAffection[person.id] : undefined;
  const affectionLevel = affection?.level ?? '—';
  const affectionProgress = affection?.progress ?? 0;
  // Engine projections supply all status values; empty bars indicate loading.
  const { save } = useSave();
  const characterLevel = save?.player.level ?? '—';
  const characterProgress = save?.characterStats.levelProgress ?? 0;
  return (
    <div className="home-container">
      {/* The status on the left takes the width that the buttons on the right leave. */}
      <div className="pointer-events-none fixed inset-x-4 top-4 z-50 flex items-start justify-between gap-3 *:pointer-events-auto">
      {/* Left side status indicators */}
      <div className="flex min-w-0 flex-col gap-4 items-start">
        {/* Character Name */}
        {/* The debug badge ends 4px below the top of this column. */}
        <div className="relative top-1 flex max-w-full items-center gap-2">
          <div className="flex w-8 shrink-0 items-center justify-center">
            <Sparkles
              size={26}
              className="text-purple-400"
              fill="currentColor"
              style={{ filter: 'drop-shadow(0 0 1px white) drop-shadow(0 0 2px white) drop-shadow(1px 2px 2px rgba(192, 132, 252, 0.6)) drop-shadow(2px 4px 4px rgba(192, 132, 252, 0.6))' }}
            />
          </div>
          <span
            className="line-clamp-2 min-w-0 text-lg italic font-bold tracking-wider text-white [overflow-wrap:anywhere]"
            style={{
              fontFamily: 'Georgia, serif',
              WebkitTextStroke: '0.5px rgba(180, 180, 180, 0.6)',
              textShadow: '0 1px 2px rgba(180, 180, 180, 0.4), 0 0 6px rgba(255, 255, 255, 0.3), 0 0 12px rgba(255, 255, 255, 0.15)',
              filter: 'drop-shadow(0 1px 1px rgba(180, 180, 180, 0.4))',
              letterSpacing: '0.1em',
            }}
          >
            {characterName}
          </span>
        </div>

        {/* Character Level */}
        <div className="flex items-center gap-2">
          <div className="relative flex w-8 items-center justify-center">
            <Star
              size={28}
              className="text-yellow-400"
              fill="currentColor"
              style={{ filter: 'drop-shadow(0 0 1px white) drop-shadow(0 0 2px white) drop-shadow(1px 2px 2px rgba(250, 204, 21, 0.6)) drop-shadow(2px 4px 4px rgba(250, 204, 21, 0.6))' }}
            />
            <span
              className="absolute text-lg font-semibold italic text-white"
              style={{ fontFamily: 'Georgia, serif', textShadow: '0 1px 2px rgba(0,0,0,0.8), 0 0 4px rgba(0,0,0,0.5)', transform: 'translateY(-2px)' }}
            >
              {characterLevel}
            </span>
          </div>
          <div
            className="h-2 w-20 rounded-full bg-white/10"
            style={{
              boxShadow: '0 0 10px rgba(250, 204, 21, 0.5), 0 0 16px rgba(250, 204, 21, 0.25), inset 0 0 0 1px rgba(250, 204, 21, 0.5), 0 0 0 1px rgba(255, 255, 255, 1)'
            }}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-yellow-400 to-amber-500"
              style={{ width: `${characterProgress}%`, boxShadow: '0 0 8px rgba(250, 204, 21, 0.9), 0 0 14px rgba(250, 204, 21, 0.4)' }}
            />
          </div>
        </div>

        {/* Affection Level */}
        <div className="flex items-center gap-2">
          <div className="relative flex w-8 items-center justify-center">
            <Heart
              size={28}
              className="text-pink-400"
              fill="currentColor"
              style={{ filter: 'drop-shadow(0 0 1px white) drop-shadow(0 0 2px white) drop-shadow(1px 2px 2px rgba(244, 114, 182, 0.6)) drop-shadow(2px 4px 4px rgba(244, 114, 182, 0.6))' }}
            />
            <span
              className="absolute text-lg font-semibold italic text-white"
              style={{ fontFamily: 'Georgia, serif', textShadow: '0 1px 2px rgba(0,0,0,0.8), 0 0 4px rgba(0,0,0,0.5)', transform: 'translateY(-2px)' }}
            >
              {affectionLevel}
            </span>
          </div>
          <div
            className="h-2 w-10 rounded-full bg-white/10"
            style={{
              boxShadow: '0 0 10px rgba(244, 114, 182, 0.5), 0 0 16px rgba(244, 114, 182, 0.25), inset 0 0 0 1px rgba(244, 114, 182, 0.5), 0 0 0 1px rgba(255, 255, 255, 1)'
            }}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-400 to-pink-500"
              style={{ width: `${affectionProgress}%`, boxShadow: '0 0 8px rgba(244, 114, 182, 0.9), 0 0 14px rgba(244, 114, 182, 0.4)' }}
            />
          </div>
        </div>

        {readContactAgain && (
          <button className="flex min-h-11 items-center gap-1.5 rounded-xl border border-white/30 bg-black/45 px-3 text-base text-white backdrop-blur-md" onClick={readContactAgain} type="button">
            <RotateCw aria-hidden size={18} />{t("common.retry")}
          </button>
        )}

        {contact?.offline && (
          <span className="rounded-full border border-white/30 bg-black/60 px-3 text-base text-white" data-testid="home-offline">{t("home.offline")}</span>
        )}

        {/* What a draft says is not public yet, and its author can go on with it. */}
        {contact?.draftId && (
          <div className="flex flex-col items-start gap-1 text-white" data-testid="home-draft">
            <span className="rounded-full border border-amber-300/40 bg-amber-500/60 px-3 text-base whitespace-nowrap">{t(draft?.state === "live" && draft.changed ? "home.draft.changed" : `create.state.${draft?.state ?? "draft"}`)}</span>
            <Link aria-label={t("home.draft.edit")} className="flex size-11 items-center justify-center rounded-full border border-white/30 bg-black/45 backdrop-blur-md" params={{ draftId: contact.draftId }} to="/create/$draftId">
              <PencilLine aria-hidden size={20} />
            </Link>
          </div>
        )}
      </div>

      {/* Right side menu buttons. A row on a phone on its side, where the notch takes the touches in the middle of the edge. */}
      <div className="relative flex shrink-0 flex-col gap-3 [@media_(orientation:landscape)_and_(max-height:500px)]:flex-row">
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" data-testid="home-action-menu" />
        {scopedMenuItems.map(({ key, icon: Icon, label, action, id }) => (
          <LiquidGlass
            key={key}
            id={id}
            label={label}
            onClick={action}
          >
            <Icon size={24} strokeWidth={2} />
          </LiquidGlass>
        ))}
      </div>
      </div>

      {/* Character display */}
      <main className="character-stage">
        {poster}
      </main>

      {/* Chat messages container - only visible in text mode */}
      {chatMode === "text" && (
        <ChatPanelLayout onClose={() => setChatMode("off")}>
          {draftRenewed && <p className="pb-3 text-center text-base text-white/80" role="status">{t("home.draft.renewed")}</p>}
          <CharacterChatTranscript
            messages={messages}
            earlier={earlier}
            loading={isHistoryLoading}
            ready={chatReady}
            contact={contact}
          />
        </ChatPanelLayout>
      )}

      {showContacts && (
        <ContactsModal draftGone={showDraftGone} onClose={() => { setShowContacts(false); setShowDraftGone(false); }} />
      )}
      {showOutfits && outfitOwner && (
        <OutfitModal characterId={outfitOwner} options={portraitOptions} onClose={() => setShowOutfits(false)} />
      )}
    </div>
  );
}
