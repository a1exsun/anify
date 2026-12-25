import { useAppI18n } from "@/i18n/useAppI18n";
import { useAccountBootstrapStore } from "@/stores/accountBootstrapStore";

function getCategoryMessage(
  category: ReturnType<typeof useAccountBootstrapStore.getState>["errorCategory"],
  t: ReturnType<typeof useAppI18n>["t"],
) {
  switch (category) {
    case "offline":
      return t("common.accountBootstrap.categories.offline");
    case "service-unavailable":
      return t("common.accountBootstrap.categories.serviceUnavailable");
    case "timeout":
      return t("common.accountBootstrap.categories.timeout");
    case "unauthorized":
      return t("common.accountBootstrap.categories.unauthorized");
    default:
      return t("common.accountBootstrap.categories.unknown");
  }
}

export function AccountBootstrapNotice() {
  const { t } = useAppI18n();
  const error = useAccountBootstrapStore((state) => state.error);
  const errorCategory = useAccountBootstrapStore((state) => state.errorCategory);
  const requestRetry = useAccountBootstrapStore((state) => state.requestRetry);
  const status = useAccountBootstrapStore((state) => state.status);

  if (status !== "degraded" && status !== "error") {
    return null;
  }

  return (
    <div className="pointer-events-auto px-4 pt-4 md:px-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 rounded-2xl border border-amber-300/20 bg-black/45 p-4 text-white shadow-[0_18px_60px_rgba(0,0,0,0.32)] backdrop-blur-xl">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <p className="text-base font-semibold tracking-[0.14em] text-amber-200/90 uppercase">
              {t("common.error")}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-white">
              {t("common.accountBootstrap.title")}
            </h2>
            <p className="mt-2 text-base leading-6 text-white/76">
              {t("common.accountBootstrap.body")}
            </p>
            <p className="mt-2 text-base leading-6 text-amber-100/88">
              {getCategoryMessage(errorCategory, t)}
            </p>
            {error && (
              <p className="mt-2 text-base leading-5 text-white/50">
                {error.message}
              </p>
            )}
          </div>

          <button
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-white/18 bg-white/10 px-4 text-base font-medium text-white transition hover:bg-white/16"
            onClick={requestRetry}
            type="button"
          >
            {t("common.accountBootstrap.retry")}
          </button>
        </div>
      </div>
    </div>
  );
}
