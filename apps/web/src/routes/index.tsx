import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BookUser, Heart, MessageCircle, Phone, Shirt, Sparkles, Star, X } from "lucide-react";

import { ContactsModal } from "@/components/ContactsModal";
import { OutfitModal } from "@/components/OutfitModal";
import { CharacterChatTranscript } from "@/components/CharacterChatTranscript";
import { ChatPanelLayout } from "@/components/ChatPanelLayout";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useChatMode } from "@/contexts/ChatModeContext";
import { useGameData } from "@/contexts/GameDataContext";
import { useCurrentWorld } from "@/contexts/WorldContext";
import { useAllCharacters } from "@/hooks/useAllCharacters";
import { useCharacters } from "@/hooks/useCharacters";
import { useCharacterStore } from "@/stores/characterStore";
import { characterPortraitOptions, selectedCharacterPortrait } from "@/lib/characterPortraits";
import { useOutfitStore } from "@/stores/outfitStore";
import { useSave } from "@/hooks/useSave";
import { useAppI18n } from "@/i18n/useAppI18n";
import { isMobileDevice } from "@/lib/deviceDetect";

type SearchParams = {
  mode?: "voice" | "chat";
};

export const Route = createFileRoute("/")({
  component: Dashboard,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    mode: search.mode === "voice" ? "voice" : search.mode === "chat" ? "chat" : undefined,
  }),
});

// Request gyroscope permission (needed for iOS 13+)
async function requestGyroPermission() {
  if (typeof DeviceOrientationEvent !== "undefined") {
    const DeviceOrientation = DeviceOrientationEvent as any;

    if (typeof DeviceOrientation.requestPermission === "function") {
      try {
        const permission = await DeviceOrientation.requestPermission();

        if (permission === "granted") {
          window.dispatchEvent(new CustomEvent("gyro-permission-granted"));
        }
      } catch (error) {
        console.error("Gyro permission error:", error);
      }
    } else {
      // Non-iOS or older browsers don't need permission
      window.dispatchEvent(new CustomEvent("gyro-permission-granted"));
    }
  }
}

function Dashboard() {
  const { t } = useAppI18n();
  const { isChatMode, setChatMode, chatMode } = useChatMode();
  const { mode } = Route.useSearch();
  const isMobileLaunchDevice = isMobileDevice();
  const [showContacts, setShowContacts] = useState(false);
  const [showOutfits, setShowOutfits] = useState(false);
  const { messages, earlier, chatHistoryLoading: isHistoryLoading } = useGameData();
  const { activeCharacterId } = useCharacterStore();
  const { getCharacter } = useAllCharacters();
  const { defaultCharacter } = useCharacters();
  const currentWorld = useCurrentWorld();
  const { getEquippedOutfitId } = useOutfitStore();
  const activeCharacter = activeCharacterId ? getCharacter(activeCharacterId) : null;
  const displayedCharacter = activeCharacter ?? defaultCharacter;
  const equippedOutfitId = displayedCharacter ? getEquippedOutfitId(displayedCharacter.id) : undefined;


  // Track whether URL mode has been processed to avoid overriding manual mode changes
  const processedModeRef = useRef<string | undefined>(undefined);

  // Auto-trigger chat mode based on URL params (only on initial load or when mode param changes)
  useEffect(() => {
    // Skip if we've already processed this mode value
    if (processedModeRef.current === mode) return;

    if (mode === "voice" && chatMode !== "voice") {
      requestGyroPermission().then(() => {
        setChatMode("voice");
        processedModeRef.current = mode;
      });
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

  const enterVoiceMode = async () => {
    if (!isChatMode) {
      await requestGyroPermission();
    }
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
  const characterName = displayedCharacter?.name ?? t("home.unselectedCharacter");
  const portraitOptions = characterPortraitOptions(displayedCharacter, currentWorld?.outfits ?? [], t("overlay.outfit.defaultName"));
  const portrait = selectedCharacterPortrait(portraitOptions, equippedOutfitId);
  const characterPortrait = portrait?.imageUrl ?? null;
  const poster = (
    <div className="character-wrapper">
      {characterPortrait && <img alt={t("home.characterImageAlt")} src={characterPortrait} />}
    </div>
  );
  const affection = displayedCharacter ? currentWorld?.characterAffection[displayedCharacter.id] : undefined;
  const affectionLevel = affection?.level ?? '—';
  const affectionProgress = affection?.progress ?? 0;
  // Engine projections supply all status values; empty bars indicate loading.
  const { save } = useSave();
  const characterLevel = save?.player.level ?? '—';
  const characterProgress = save?.characterStats.levelProgress ?? 0;
  return (
    <div className="home-container">
      {/* Left side status indicators */}
      <div className="fixed left-4 top-4 z-50 flex flex-col gap-4 items-start">
        {/* Character Name */}
        {/* The debug badge ends 4px below the top of this column. */}
        <div className="relative top-1 flex items-center gap-2">
          <div className="flex w-8 items-center justify-center">
            <Sparkles
              size={26}
              className="text-purple-400"
              fill="currentColor"
              style={{ filter: 'drop-shadow(0 0 1px white) drop-shadow(0 0 2px white) drop-shadow(1px 2px 2px rgba(192, 132, 252, 0.6)) drop-shadow(2px 4px 4px rgba(192, 132, 252, 0.6))' }}
            />
          </div>
          <span
            className="text-lg italic font-bold tracking-wider text-white"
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
      </div>

      {/* Right side menu buttons. A row on a phone on its side, where the notch takes the touches in the middle of the edge. */}
      <div className="fixed right-4 top-4 z-50 flex flex-col gap-3 [@media_(orientation:landscape)_and_(max-height:500px)]:flex-row">
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" data-testid="home-action-menu" />
        {scopedMenuItems.map(({ key, icon: Icon, label, action, id }) => (
          <LiquidGlass
            key={key}
            id={id}
            onClick={action}
          >
            <Icon size={24} strokeWidth={2} />
            <span className="sr-only">{label}</span>
          </LiquidGlass>
        ))}
      </div>

      {/* Character display */}
      <main className="character-stage">
        {poster}
      </main>

      {/* Chat messages container - only visible in text mode */}
      {chatMode === "text" && (
        <ChatPanelLayout onClose={() => setChatMode("off")}>
          <CharacterChatTranscript
            messages={messages}
            earlier={earlier}
            loadingNotice={isHistoryLoading && messages.length === 0 ? (
              <div className="flex justify-center p-4">
                <div className="flex items-center gap-2 text-base text-white/40 italic">
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-400/50 animate-pulse" />
                  {t("home.syncingConversation")}
                </div>
              </div>
            ) : undefined}
          />
        </ChatPanelLayout>
      )}

      {showContacts && (
        <ContactsModal onClose={() => setShowContacts(false)} />
      )}
      {showOutfits && displayedCharacter && (
        <OutfitModal characterId={displayedCharacter.id} onClose={() => setShowOutfits(false)} />
      )}
    </div>
  );
}
