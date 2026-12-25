import { useAppI18n } from "@/i18n/useAppI18n";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * Lies in the 20px between the notch and the Dock, above every panel, and lets every press through.
 * It is only as wide as its text: iOS colors the status bar of an installed app from a fixed layer across the top edge.
 */
export function DebugBadge() {
  const { t } = useAppI18n();
  if (!useSettingsStore((state) => state.debugMode)) return null;
  return (
    <span className="pointer-events-none fixed left-1/2 top-[var(--mobile-safe-top)] z-[10060] -translate-x-1/2 rounded-b-lg bg-amber-300 px-2 text-base leading-5 font-semibold text-black" data-testid="debug-mode-badge">{t("settings.developer.debug")}</span>
  );
}
