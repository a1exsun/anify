import { X } from "lucide-react";

import { useAppI18n } from "@/i18n/useAppI18n";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useGlobalRequestErrorStore, type GlobalRequestErrorNotice } from "@/stores/globalRequestErrorStore";

function getSummary(status: number | undefined, t: ReturnType<typeof useAppI18n>["t"]): string {
  if (status == null) {
    return t("common.globalApiError.network");
  }

  if (status >= 500) {
    return t("common.globalApiError.server");
  }

  if (status >= 400) {
    return t("common.globalApiError.client");
  }

  return t("common.globalApiError.unknown");
}

export function GlobalRequestErrorBubble({ notice }: { notice: GlobalRequestErrorNotice }) {
  const { t } = useAppI18n();
  const dismiss = useGlobalRequestErrorStore((state) => state.dismiss);

  const statusLabel = notice.status == null ? t("common.globalApiError.networkShort") : `HTTP ${notice.status}`;
  const summary = getSummary(notice.status, t);

  return (
    <LiquidGlass
      aberrationIntensity={1.4}
      backgroundColor="rgba(120, 10, 22, 0.54)"
      blurAmount={16}
      cornerRadius={24}
      displacementScale={48}
      fullWidth
      fullWidthContentLayout="stretch"
      padding="0"
    >
      <div data-testid="global-request-error" className="flex items-start gap-3 rounded-[24px] border border-red-200/18 bg-gradient-to-r from-red-500/26 via-red-500/12 to-red-400/22 px-4 py-3 text-white shadow-[0_22px_70px_rgba(90,8,20,0.38)] md:px-5">
        <div className="hidden sm:block mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-red-200 shadow-[0_0_18px_rgba(254,202,202,0.85)]" />

        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-base font-semibold tracking-[0.12em] text-red-50/96 uppercase">
              {t("common.globalApiError.title")}
            </p>
            <span className="rounded-full border border-white/16 bg-white/10 px-2 py-0.5 text-base font-medium text-red-50/88">
              {statusLabel}
            </span>
          </div>

          <p className="mt-1 text-base font-medium text-red-50/94">
            {summary}
          </p>

          {notice.endpoint && (
            <p className="mt-1 truncate text-base text-red-100/72">
              {notice.endpoint}
            </p>
          )}

          {notice.detail && (
            <p className="mt-2 line-clamp-2 text-base leading-5 text-red-50/76">
              {notice.detail}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col-reverse items-end gap-2 sm:flex-row sm:items-center">
          {notice.retry && (
            <button
              className="rounded-full border border-white/14 bg-white/10 min-h-11 px-2 py-1.5 text-base font-medium text-white/92 transition hover:bg-white/16"
              onClick={() => {
                void notice.retry?.();
              }}
              type="button"
            >
              {t("common.globalApiError.retry")}
            </button>
          )}

          <button
            aria-label={t("common.globalApiError.dismiss")}
            className="inline-flex size-11 items-center justify-center rounded-full border border-white/12 bg-white/8 text-white/78 transition hover:bg-white/14 hover:text-white"
            onClick={dismiss}
            type="button"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </LiquidGlass>
  );
}
