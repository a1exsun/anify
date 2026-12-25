import { useAppI18n } from "@/i18n/useAppI18n";
import { useSettingsStore } from "@/stores/settingsStore";

/** Lies in the 20px between the notch and the Dock, above every panel, and lets every press through. */
export function DebugBadge() {
  const { t } = useAppI18n();
  if (!useSettingsStore((state) => state.debugMode)) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[var(--mobile-safe-top)] z-[10060] flex justify-center">
      <span className="rounded-b-lg bg-amber-300 px-2 text-base leading-5 font-semibold text-black" data-testid="debug-mode-badge">{t("settings.developer.debug")}</span>
    </div>
  );
}
