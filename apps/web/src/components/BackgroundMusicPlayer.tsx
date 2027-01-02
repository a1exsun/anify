import { useLocation } from "@tanstack/react-router";
import { Volume2, VolumeX } from "lucide-react";
import * as React from "react";
import useSWR from "swr";

import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useTable } from "@/game-host/useTable";
import { useAppI18n } from "@/i18n/useAppI18n";
import { fetchFromServer } from "@/lib/fetchFromServer";
import { useSettingsStore } from "@/stores/settingsStore";
import { reportSoundBlocked, setSound, useSound } from "@/stores/sound";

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

/** Only a clear answer that the file is missing counts. An installation of its own may have no music. */
const hasMusic = (track: string) => fetchFromServer(track, { method: "HEAD" }).then(({ status }) => status !== 404, () => true);

export function BackgroundMusicPlayer() {
  const { t } = useAppI18n();
  const location = useLocation();
  const volume = useSettingsStore(({ audio }) => getMusicVolume(audio.masterVolume, audio.musicVolume));
  const sound = useSound();
  const { data: musicExists = false } = useSWR(AUDIO_TRACKS[0], hasMusic, { revalidateIfStale: false, revalidateOnFocus: false, revalidateOnReconnect: false });
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  React.useEffect(() => {
    if (!sound || !musicExists) return;
    const audio = new Audio();
    audio.preload = "none";
    audioRef.current = audio;

    const play = () => {
      if (document.hidden) return;
      if (!audio.src) audio.src = getRandomTrack();
      audio.play().catch((error: unknown) => {
        const name = error instanceof DOMException ? error.name : "";
        if (name === "NotAllowedError") reportSoundBlocked();
        // A pause interrupts a start.
        else if (name !== "AbortError") console.warn("[BackgroundMusicPlayer] Failed to start playback:", error);
      });
    };
    const handleEnded = () => {
      audio.src = getRandomTrack(audio.src);
      play();
    };
    // A phone keeps playing for a page that is out of sight.
    const handleVisibility = () => {
      if (document.hidden) audio.pause();
      else play();
    };

    audio.addEventListener("ended", handleEnded);
    document.addEventListener("visibilitychange", handleVisibility);
    play();

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      audio.removeEventListener("ended", handleEnded);
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    };
  }, [sound, musicExists]);

  React.useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume, sound, musicExists]);

  const buttonLabel = t(sound ? "sound.turnOff" : "sound.turnOn");
  const Icon = sound ? Volume2 : VolumeX;
  const exploring = location.pathname === "/explore";
  // The hand of the player lies where the button is.
  const atTable = useTable() !== undefined;

  if (!musicExists || location.pathname === "/adventure" || atTable) return null;
  return (
    <button
      type="button"
      data-testid="background-music-button"
      aria-label={buttonLabel}
      title={buttonLabel}
      onClick={() => setSound(!sound)}
      // Above the movement stick of the scene, or beside it on a phone on its side, where the notch above the stick takes the touches.
      style={exploring ? { bottom: "calc(var(--mobile-control-bottom) + var(--scene-stick) + 0.75rem)" } : undefined}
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
    </button>
  );
}
