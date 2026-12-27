import { createFileRoute, Outlet } from "@tanstack/react-router";

import { isDraftPath } from "@/explore-ue/draft";
import { isSafeOAuthReturnPath } from "../../server/anify-oauth";

export const Route = createFileRoute("/_auth")({
  component: () => <Outlet />,
  validateSearch: (search: Record<string, unknown>): { oauthCallback?: string } => ({
    oauthCallback:
      typeof search.oauthCallback === "string" && (isSafeOAuthReturnPath(search.oauthCallback) || isDraftPath(search.oauthCallback))
        ? search.oauthCallback
        : undefined,
  }),
  // A new player registers and verifies the email before the login that leads back.
  // retainSearchParams would take the key without a value, which the check above leaves, for an answer.
  search: { middlewares: [({ search, next }) => {
    const result = next(search);
    return { ...result, oauthCallback: result.oauthCallback ?? search.oauthCallback };
  }] },
});
