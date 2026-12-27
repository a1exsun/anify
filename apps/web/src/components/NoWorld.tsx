import { useAppI18n } from "@/i18n/useAppI18n";

/** Stands in for every page of the game while Engine has no world to start in. */
export function NoWorld() {
  const { t } = useAppI18n();
  return (
    <main className="absolute inset-0 flex items-center justify-center overflow-auto bg-black p-4 text-white" data-testid="no-world">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold">{t("common.noWorld.title")}</h1>
        <p className="mt-3 text-base leading-7 text-white/75">{t("common.noWorld.body")}</p>
        <a className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-white/15 px-6" href={import.meta.env.VITE_STUDIO_ORIGIN}>{t("common.noWorld.studio")}</a>
      </div>
    </main>
  );
}
