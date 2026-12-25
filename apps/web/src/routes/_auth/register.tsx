import { createFileRoute } from "@tanstack/react-router";

import { InstallGuide } from "@/components/auth/InstallGuide";
import { GUIDE_STEPS, type GuideStep } from "@/lib/installGuide";

import { AuthEntryPage } from "./login";

export const Route = createFileRoute("/_auth/register")({
  component: Register,
  validateSearch: (search: Record<string, unknown>): { guide?: GuideStep } => ({
    guide: GUIDE_STEPS.find((step) => step === search.guide),
  }),
});

function Register() {
  const { guide } = Route.useSearch();
  if (guide) return <InstallGuide step={guide} />;
  return <AuthEntryPage mode="register" />;
}
