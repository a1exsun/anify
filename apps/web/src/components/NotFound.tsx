import { useNavigate } from "@tanstack/react-router";

import { useAppI18n } from "@/i18n/useAppI18n";

export function NotFound() {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  return (
    <main className="absolute inset-0 flex items-center justify-center overflow-auto bg-black p-4 text-white">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold">{t("common.notFound.title")}</h1>
        <button className="mt-5 min-h-11 rounded-lg bg-white/15 px-6" onClick={() => void navigate({ to: "/" })} type="button">{t("common.notFound.home")}</button>
      </div>
    </main>
  );
}
