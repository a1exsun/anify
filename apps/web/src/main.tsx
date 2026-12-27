import { reportError } from "./lib/observability/reports";
import "@fontsource/cinzel/400.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/lato/400.css";
import "@fontsource/lato/700.css";
import "./index.css";
import i18n from "./i18n";

import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { catchOpenRouterReturn } from "./create/openrouter";
// Import the route tree
import { routeTree } from "./routeTree.gen";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { captureInstallPrompt } from "./lib/installGuide";
import { registerServiceWorker } from "./lib/registerServiceWorker";
import { subscribeAuthState } from "./lib/auth/current-user";
import { warmCodexShellForUser } from "./lib/codex-shell/warmup";
import { warmCodexShell } from "./lib/codex-shell/client";

catchOpenRouterReturn();
captureInstallPrompt();
registerServiceWorker();

const stopShellWarmup = subscribeAuthState((user) => {
  void warmCodexShellForUser(user, warmCodexShell);
});
import.meta.hot?.dispose(stopShellWarmup);

// Create the router
const router = createRouter({ routeTree, notFoundMode: "root" });

// Register the router for type safety
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }

  interface HistoryState {
    registeredEmail?: string;
    /** The player came from the page where this room is made, and leaves to it. */
    fromCreate?: boolean;
  }
}

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- root element always exists in index.html
createRoot(document.getElementById("root")!, {
  // The router shows its own page for most errors, and no other place hears of them.
  onCaughtError: (error) => {
    console.error(error);
    reportError(error);
  },
}).render(
  <StrictMode>
    <ErrorBoundary
      fallback={(error) => (
        <div role="alert" style={{ color: "#eef2ff", padding: 16 }}>
          <h2>{i18n.t("common.crash.title")}</h2>
          <pre>{error instanceof Error ? error.message : String(error)}</pre>
        </div>
      )}
    >
      <RouterProvider router={router} />
    </ErrorBoundary>
  </StrictMode>,
);
