import { useSyncExternalStore } from "react";

export const GUIDE_STEPS = ["verify", "install", "open"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

export type InstallTarget =
  | "installed"
  | "iphoneSafari"
  | "iphoneSafari26"
  | "ipadSafari"
  | "ipadSafari26"
  | "iosChrome"
  | "openInSafari"
  | "androidChrome"
  | "openInChrome"
  | "desktopChrome"
  | "macSafari"
  | "unsupported";

// In-app browsers add their own name after "Safari/…" or leave that part out.
const PLAIN_SAFARI = /Version\/(\d+)[\d.]*( Mobile\/\w+)? Safari\/[\d.]+$/;
const PLAIN_CHROME = /Chrome\/[\d.]+( Mobile)? Safari\/[\d.]+$/;

export function detectInstallTarget(userAgent: string, maxTouchPoints: number, isStandalone: boolean): InstallTarget {
  if (isStandalone) return "installed";

  const isIPhone = /iPhone|iPod/.test(userAgent);
  // Safari on iPad reports itself as a Mac.
  if (isIPhone || /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    if (/CriOS\//.test(userAgent)) return "iosChrome";
    const version = Number(PLAIN_SAFARI.exec(userAgent)?.[1]);
    if (!version) return "openInSafari";
    // Safari 27 moved the page menu and renamed a step of the share sheet.
    if (version < 27) return isIPhone ? "iphoneSafari26" : "ipadSafari26";
    return isIPhone ? "iphoneSafari" : "ipadSafari";
  }

  if (/Android/.test(userAgent)) {
    return PLAIN_CHROME.test(userAgent) && !/; wv\)/.test(userAgent) ? "androidChrome" : "openInChrome";
  }

  if (PLAIN_CHROME.test(userAgent)) return "desktopChrome";
  // Safari can add a site to the Dock since version 17.
  return /Macintosh/.test(userAgent) && Number(PLAIN_SAFARI.exec(userAgent)?.[1]) >= 17 ? "macSafari" : "unsupported";
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
}

let installPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setInstallPrompt(next: InstallPromptEvent | null) {
  installPrompt = next;
  listeners.forEach((listener) => listener());
}

/** Chrome sends the event once, soon after the page loads, so it has to be caught before the guide opens. */
export function captureInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => setInstallPrompt(event as InstallPromptEvent));
}

export function useInstallPrompt() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => installPrompt,
  );
}

/** Each event can ask only once; after a refusal the guide falls back to the menu steps. */
export async function askToInstall(event: InstallPromptEvent) {
  const { outcome } = await event.prompt();
  if (outcome === "dismissed") setInstallPrompt(null);
}
