import { Loader2 } from "lucide-react";
import { useAppI18n } from "@/i18n/useAppI18n";
import { codexProgressActivity } from "@/lib/codex-shell/progress";
import type { CodexRunProgress } from "@/lib/codex-shell/types";

export function CodexRunStatus({ progress, elapsedSeconds }: {
  progress: CodexRunProgress | null;
  elapsedSeconds: number;
}) {
  const { t } = useAppI18n();
  const current = progress ?? { phase: "preparing", state: "in_progress" };
  const activity = t(`adventure.progress.activities.${codexProgressActivity(current)}`);
  return (
    <div data-testid="codex-run-status" className="flex items-center justify-center gap-2 px-4 py-3 text-base text-slate-300">
      <Loader2 size={16} className="shrink-0 animate-spin text-amber-200/80" aria-hidden="true" />
      <span role="status" aria-live="polite" aria-atomic="true">
        {t(`adventure.progress.${current.state}`, { activity })}
      </span>
      <span className="shrink-0 tabular-nums text-slate-400">
        {t("common.time.secondsShort", { count: elapsedSeconds })}
      </span>
    </div>
  );
}
