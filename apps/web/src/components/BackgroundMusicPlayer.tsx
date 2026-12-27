import { useLocation } from "@tanstack/react-router";
import { Volume2, VolumeX } from "lucide-react";
import * as React from "react";
import useSWR from "swr";

import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useTable } from "@/game-host/useTable";
import { useAppI18n } from "@/i18n/useAppI18n";
import { fetchFromServer } from "@/lib/fetchFromServer";
import { useSettingsStore } from "@/stores/settingsStore";

const AUDIO_TRACKS = [
  "/r2/web/v1/music/explore-01.mp3",
  "/r2/web/v1/music/explore-02.mp3",
  "/r2/web/v1/music/explore-03.mp3",
  "/r2/web/v1/music/explore-04.mp3",
] as const;

function getRandomTrack(excludeTrack?: string | null) {
  const candidates = AUDIO_TRACKS.filter((track) => !excludeTrack?.endsWith(track));
  const pool = candidates.length > 0 ? candidates : AUDIO_TRACKS;

  return pool[Math.floor(Math.random() * pool.length)];
}

function getMusicVolume(masterVolume: number, musicVolume: number) {
  return Math.max(0, Math.min(1, (masterVolume / 100) * (musicVolume / 100)));
}

function isAutoplayBlockedError(error: unknown) {
  return error instanceof DOMException && error.name === "NotAllowedError";
}

function isPlaybackInterruptedError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

/** Only a clear answer that the file is missing counts. An installation of its own may have no music. */
const hasMusic = (track: string) => fetchFromServer(track, { method: "HEAD" }).then(({ status }) => status !== 404, () => true);

export function BackgroundMusicPlayer() {
  const { t } = useAppI18n();
  const location = useLocation();
  const masterVolume = useSettingsStore((state) => state.audio.masterVolume);
  const musicEnabled = useSettingsStore((state) => state.audio.musicEnabled);
  const musicVolume = useSettingsStore((state) => state.audio.musicVolume);
  const updateAudio = useSettingsStore((state) => state.updateAudio);
  const { data: musicExists = false } = useSWR(AUDIO_TRACKS[0], hasMusic, { revalidateIfStale: false, revalidateOnFocus: false, revalidateOnReconnect: false });
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const musicEnabledRef = React.useRef(musicEnabled);
  const hasInitializedPlaybackRef = React.useRef(false);
  const [autoplayBlocked, setAutoplayBlocked] = React.useState(false);
  const [showAutoplayPrompt, setShowAutoplayPrompt] = React.useState(false);

  React.useEffect(() => {
    musicEnabledRef.current = musicEnabled;
  }, [musicEnabled]);

  const selectTrack = React.useCallback((excludeTrack?: string | null) => {
    const nextTrack = getRandomTrack(excludeTrack);
    const audio = audioRef.current;

    if (audio) {
      audio.src = nextTrack;
    }

    return nextTrack;
  }, []);

  const startPlayback = React.useCallback(
    async ({
      forceNextTrack = false,
      showPromptOnBlock = false,
    }: {
      forceNextTrack?: boolean;
      showPromptOnBlock?: boolean;
    } = {}) => {
      const audio = audioRef.current;
      if (!audio || !musicEnabledRef.current || document.hidden) {
        return false;
      }

      const currentTrack = audio.currentSrc || audio.src || null;
      if (forceNextTrack || !currentTrack) {
        selectTrack(forceNextTrack ? currentTrack : null);
      }

      try {
        await audio.play();
        setAutoplayBlocked(false);
        setShowAutoplayPrompt(false);
        return true;
      } catch (error) {
        if (isAutoplayBlockedError(error)) {
          setAutoplayBlocked(true);
          if (showPromptOnBlock) {
            setShowAutoplayPrompt(true);
          }
          return false;
        }
        if (isPlaybackInterruptedError(error)) {
          return false;
        }

        console.warn("[BackgroundMusicPlayer] Failed to start playback:", error);
        return false;
      }
    },
    [selectTrack]
  );

  React.useEffect(() => {
    // Without a player nothing below asks for a track.
    if (!musicExists) return;
    const audio = new Audio();
    audio.preload = "none";
    audio.loop = false;
    audio.volume = getMusicVolume(masterVolume, musicVolume);
    audioRef.current = audio;

    const handlePlaying = () => {
      setAutoplayBlocked(false);
      setShowAutoplayPrompt(false);
    };
    const handleEnded = () => {
      void startPlayback({ forceNextTrack: true });
    };
    const handleError = () => undefined;
    // A phone keeps playing for a page that is out of sight. `startPlayback` leaves music alone that the player turned off.
    const handleVisibility = () => {
      if (document.hidden) audio.pause();
      else void startPlayback();
    };

    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);
    document.addEventListener("visibilitychange", handleVisibility);

    if (musicEnabled) {
      void startPlayback();
    }

    return () => {
      audio.pause();
      audio.src = "";
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      document.removeEventListener("visibilitychange", handleVisibility);
      audioRef.current = null;
    };
  }, [musicExists, startPlayback]);

  React.useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    audio.volume = getMusicVolume(masterVolume, musicVolume);
  }, [masterVolume, musicVolume]);

  React.useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    if (!hasInitializedPlaybackRef.current) {
      hasInitializedPlaybackRef.current = true;
      return;
    }

    if (!musicEnabled) {
      audio.pause();
      audio.currentTime = 0;
      setAutoplayBlocked(false);
      setShowAutoplayPrompt(false);
      return;
    }

    void startPlayback();
  }, [musicEnabled, musicExists, startPlayback]);

  const handleToggle = async () => {
    if (musicEnabled && !autoplayBlocked) {
      musicEnabledRef.current = false;
      setAutoplayBlocked(false);
      setShowAutoplayPrompt(false);
      updateAudio({ musicEnabled: false });
      return;
    }

    musicEnabledRef.current = true;
    updateAudio({ musicEnabled: true });
    await startPlayback({ showPromptOnBlock: true });
  };

  const buttonLabel = musicEnabled && !autoplayBlocked
    ? t("audioPlayer.backgroundMusic.mute")
    : t("audioPlayer.backgroundMusic.play");
  const promptTitle = t("audioPlayer.backgroundMusic.promptTitle");
  const promptDescription = t("audioPlayer.backgroundMusic.promptDescription");
  const playLabel = t("audioPlayer.backgroundMusic.playAction");
  const muteLabel = t("audioPlayer.backgroundMusic.keepMuted");
  const Icon = musicEnabled && !autoplayBlocked ? Volume2 : VolumeX;
  const exploring = location.pathname === "/explore";
  // The hand of the player lies where the button is.
  const atTable = useTable() !== undefined;

  const handlePromptPlay = async () => {
    musicEnabledRef.current = true;
    updateAudio({ musicEnabled: true });
    await startPlayback({ showPromptOnBlock: true });
  };

  const handlePromptMute = () => {
    musicEnabledRef.current = false;
    setAutoplayBlocked(false);
    setShowAutoplayPrompt(false);
    updateAudio({ musicEnabled: false });
  };

  return (
    <>
      {showAutoplayPrompt ? (
        <div className="pointer-events-auto absolute inset-0 z-[10011] flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(8,12,20,0.18)_0%,rgba(3,5,10,0.42)_100%)]"
          />
          <div className="relative z-10 w-full max-w-md">
            <LiquidGlass
              backgroundColor="rgba(255, 255, 255, 0.14)"
              blurAmount={14}
              className="overflow-hidden rounded-[28px] text-white shadow-[0_24px_70px_rgba(0,0,0,0.32)]"
              cornerRadius={28}
              fullWidth
              fullWidthContentLayout="stretch"
              padding="24px"
            >
              <div className="space-y-5">
                <div className="space-y-2 text-center">
                  <p className="text-base font-semibold tracking-[0.08em] text-white/92">{promptTitle}</p>
                  <p className="text-base leading-6 text-white/70">{promptDescription}</p>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      void handlePromptPlay();
                    }}
                    className="flex-1 rounded-full bg-white px-4 py-3 text-base font-semibold text-black transition hover:bg-white/90"
                  >
                    {playLabel}
                  </button>
                  <button
                    type="button"
                    onClick={handlePromptMute}
                    className="flex-1 rounded-full border border-white/16 bg-white/10 px-4 py-3 text-base font-semibold text-white transition hover:bg-white/16"
                  >
                    {muteLabel}
                  </button>
                </div>
              </div>
            </LiquidGlass>
          </div>
        </div>
      ) : null}
      {musicExists && location.pathname !== "/adventure" && !atTable && <button
        type="button"
        data-testid="background-music-button"
        aria-label={buttonLabel}
        title={buttonLabel}
        onClick={() => {
          void handleToggle();
        }}
        // Above the movement stick of the scene, or beside it on a phone on its side, where the notch above the stick takes the touches.
        style={exploring ? { bottom: "calc(var(--mobile-control-bottom) + 120px + 0.75rem)" } : undefined}
        className={`background-music-button pointer-events-auto fixed left-3 z-[10010] border-0 bg-transparent p-0 text-white transition hover:scale-[1.04] active:scale-95 ${exploring ? "[@media_(orientation:landscape)_and_(max-height:500px)]:left-52 [@media_(orientation:landscape)_and_(max-height:500px)]:bottom-(--music-button-bottom)!" : ""}`}
      >
        <LiquidGlass
          backgroundColor="rgba(8, 10, 14, 0.34)"
          blurAmount={14}
          cornerRadius={999}
          padding="4px"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full text-white/88">
            <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
        </LiquidGlass>
      </button>}
    </>
  );
}
