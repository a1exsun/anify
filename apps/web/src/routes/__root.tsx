import { createRootRoute, Outlet, useLocation, useMatch, useNavigate } from "@tanstack/react-router";
import { AnimatePresence } from "motion/react";
import * as React from "react";

import { AppDock } from "../components/AppDock";
import { AccountBootstrapNotice } from "../components/AccountBootstrapNotice";
import { BackgroundMusicPlayer } from "../components/BackgroundMusicPlayer";
import { ChatInput } from "../components/ChatInput";
import { CrashPage } from "../components/CrashPage";
import { DebugBadge } from "../components/DebugBadge";
import { NotFound } from "../components/NotFound";
import { NoWorld } from "../components/NoWorld";
import { GamePanel, MapPanel } from "../components/panels";
import { ChatModeProvider, useChatMode } from "../contexts/ChatModeContext";
import { GameDataProvider, useGameData } from "../contexts/GameDataContext";
import { HOME_WORLD, useWorld, WorldProvider } from "../contexts/WorldContext";
import { GmConversationProvider } from "../contexts/GmConversationContext";
import { GameEngineProvider } from "../contexts/GameEngineContext";
import { AuthProvider } from "../contexts/AuthContext";
import { getCurrentAccountSession, observeAccountSession } from "@/lib/account";
import { classifyBootstrapError } from "@/lib/bootstrapAuth";
import { useSave } from "@/hooks/useSave";
import i18n from "@/i18n";
import { useAccountBootstrapStore } from "@/stores/accountBootstrapStore";
import { normalizeAppLanguage } from "@/i18n/types";
import { useSettingsStore, type Theme } from "@/stores/settingsStore";
import { useAdventureViewStore } from "@/stores/adventureViewStore";
import { isResetWorldOnboardingPending } from "@/lib/resetWorldFlow";
import { installMobileViewportMetrics } from "@/lib/mobileViewport";
import { AppNotices } from "@/components/AppNotices";
import { InteractionFeedback } from "@/components/ui/InteractionFeedback";
import { isLoginPath } from "@/explore-ue/config";
import { afterOnboarding, draftSearch } from "@/explore-ue/draft";
import { isolationConfigured } from "@/explore-ue/scenes";

// A build replaces the condition and drops src/dev. scripts/check-build.ts proves it.
const dev = import.meta.env.DEV ? await (await import("@/dev")).loadDevTools() : null;

export const Route = createRootRoute({
  component: dev?.withDevTools(RootComponent) ?? RootComponent,
  errorComponent: dev?.withDevTools(CrashPage) ?? CrashPage,
  notFoundComponent: NotFound,
});

function RootComponent() {
  const location = useLocation();
  // Login pages are separate documents without isolation, so moving to or from them has to load a new one.
  const [startedOnLogin] = React.useState(() => isLoginPath(location.pathname));
  // The rendered route, not the address: during a navigation the old page is still mounted at the new address.
  const isAuthPage = useMatch({ from: "/_auth", shouldThrow: false }) !== undefined;
  const isNotFound = Route.useMatch({ select: (match) => match.globalNotFound });
  const changesDocument = isolationConfigured && isLoginPath(location.pathname) !== startedOnLogin;

  React.useLayoutEffect(() => {
    // The router writes its history later, so window.location still names the old page here.
    if (changesDocument) window.location.replace(startedOnLogin ? "/" : location.href);
  }, [changesDocument, location.href, startedOnLogin]);

  if (changesDocument) return null;

  if (isNotFound || matchPath(location.pathname, LIGHTWEIGHT_PUBLIC_PATHS)) {
    return (
      <>
        <InteractionFeedback routeKey={location.pathname} />
        <LightweightPublicLayout />
      </>
    );
  }

  const layout = <RootLayout isAuthPage={isAuthPage} />;

  return (
    <>
      <InteractionFeedback routeKey={location.pathname} />
      <DebugBadge />
      <AuthProvider>
        <WorldProvider>
          <GameEngineProvider>
            <ChatModeProvider>
              <GameDataProvider>
                {/* Outside the GM session, which remounts with every save. */}
                <AppNotices scrollAway={location.pathname === "/adventure"}>
                  {/* Login briefly signs an unverified account in and out, and its notice has to survive that. */}
                  {isAuthPage ? layout : <GmConversationProvider>{layout}{dev && <dev.DevSender />}</GmConversationProvider>}
                </AppNotices>
              </GameDataProvider>
            </ChatModeProvider>
          </GameEngineProvider>
        </WorldProvider>
      </AuthProvider>
    </>
  );
}

function LightweightPublicLayout() {
  return (
    <div className="app-viewport" id="app-viewport-root">
      <div className="app-content">
        <Outlet />
      </div>
    </div>
  );
}

const SCENE_BACKGROUND_PATHS = ["/", "/me", "/memories", "/cg", "/settings"] as const;
const WORLD_DATA_PATHS = ["/", "/landing", "/intro", "/me", "/memories", "/cg", "/explore", "/battle", "/adventure"] as const;
const LIGHTWEIGHT_PUBLIC_PATHS = ["/authorize"] as const;
const PUBLIC_PATHS = ["/authorize", "/login", "/register"] as const;
const DRAFT_PATHS = ["/explore", "/landing"] as const;
const ONBOARDING_OPTIONAL_PATHS = ["/admin"] as const;
const THEME_MEDIA_QUERY = "(prefers-color-scheme: dark)";
/** After this the page shows in the language of the device; a save that still arrives changes it. */
const SAVE_LANGUAGE_WAIT_MS = 3000;

function matchPath(pathname: string, routes: readonly string[]): boolean {
  return routes.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function resolveTheme(theme: Theme): "dark" | "light" {
  if (theme === "dark" || theme === "light") {
    return theme;
  }

  if (typeof window !== "undefined" && window.matchMedia(THEME_MEDIA_QUERY).matches) {
    return "dark";
  }

  return "light";
}

function applyTheme(theme: Theme) {
  const resolvedTheme = resolveTheme(theme);
  const root = document.documentElement;

  root.classList.toggle("dark", resolvedTheme === "dark");
  root.dataset.theme = resolvedTheme;
  root.style.colorScheme = resolvedTheme;
}

function RootLayout({ isAuthPage }: { isAuthPage: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const initialSession = React.useMemo(() => getCurrentAccountSession(), []);
  const [isAuthenticated, setIsAuthenticated] = React.useState<boolean | null>(initialSession ? true : null);
  const { chatMode, isChatMode } = useChatMode();
  const { chatStreaming, stopChat, chatReady, sendMessage } = useGameData();
  const { currentWorld, loadWorld, noWorld } = useWorld();
  const applyBootstrapRuntimeState = useAccountBootstrapStore((state) => state.applyRuntimeState);
  const bootstrapProfileInitialized = useAccountBootstrapStore((state) => state.profileInitialized);
  const bootstrapRetryToken = useAccountBootstrapStore((state) => state.retryToken);
  const bootstrapStatus = useAccountBootstrapStore((state) => state.status);
  const markBootstrapIdle = useAccountBootstrapStore((state) => state.markIdle);
  const {
    record: playerRecord,
    isLoading: playerStateLoading,
    error: playerStateError,
    mutate: refreshPlayerState,
  } = useSave();
  const preferredTheme = useSettingsStore((state) => state.display.theme);
  const immersiveModeEnabled = useAdventureViewStore((state) => state.immersiveModeEnabled);
  const displayTheme = location.pathname === "/adventure" && immersiveModeEnabled ? "dark" : preferredTheme;
  const displayLanguage = useSettingsStore((state) => state.display.language);
  // Elsewhere `world` is the world of an adventure.
  const { room, world } = draftSearch(matchPath(location.pathname, DRAFT_PATHS) ? location.search : {});
  const isPublic = matchPath(location.pathname, PUBLIC_PATHS);
  const isAdminRoute = matchPath(location.pathname, ONBOARDING_OPTIONAL_PATHS);
  const isSceneBackgroundRoute = matchPath(location.pathname, SCENE_BACKGROUND_PATHS);
  const isHomePage = location.pathname === "/";
  const showBackground = isSceneBackgroundRoute || isPublic;
  const needsWorldData = matchPath(location.pathname, WORLD_DATA_PATHS);
  // The save decides the language, so after a login no page is shown before it has been read, has failed once or takes too long.
  const [waitedForSave, setWaitedForSave] = React.useState(false);
  const languageKnown = useSettingsStore((state) => state.languageFromSave) || waitedForSave;
  // Once on each page: after a failure the notice offers to try again, and the next page asks anew.
  const defaultWorldLoadAttemptedRef = React.useRef<string | null>(null);
  const handledBootstrapRetryRef = React.useRef(bootstrapRetryToken);
  React.useLayoutEffect(() => {
    applyTheme(displayTheme);

    if (displayTheme !== "auto") {
      return () => applyTheme(useSettingsStore.getState().display.theme);
    }

    const mediaQuery = window.matchMedia(THEME_MEDIA_QUERY);
    const handleChange = () => applyTheme("auto");

    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, [displayTheme]);

  React.useEffect(() => {
    const nextLanguage = normalizeAppLanguage(displayLanguage);
    if (i18n.resolvedLanguage !== nextLanguage) {
      void i18n.changeLanguage(nextLanguage);
    }
  }, [displayLanguage]);

  // Route chat input through the shared game-data transport.
  const handleSendMessage = React.useCallback(
    async (message: string, onAccepted: () => void) => {
      await sendMessage(message, onAccepted);
    },
    [sendMessage]
  );

  React.useEffect(() => {
    return observeAccountSession((session) => {
      setIsAuthenticated(session ? true : false);
      if (!session) useSettingsStore.setState({ debugMode: false, languageFromSave: false });
    });
  }, []);

  React.useEffect(() => {
    if (isAuthenticated !== true) {
      defaultWorldLoadAttemptedRef.current = null;
      setWaitedForSave(false);
      markBootstrapIdle();
      return;
    }
    if (playerStateLoading) {
      applyBootstrapRuntimeState({ status: "loading" });
      return;
    }
    setWaitedForSave(true);
    if (playerStateError) {
      const error = playerStateError instanceof Error ? playerStateError : new Error(String(playerStateError));
      applyBootstrapRuntimeState({
        status: "degraded",
        errorCategory: classifyBootstrapError(error),
      });
      return;
    }
    applyBootstrapRuntimeState({
      status: "ready",
      profileInitialized: playerRecord?.profile.isInitialized ?? false,
    });
  }, [
    applyBootstrapRuntimeState,
    isAuthenticated,
    markBootstrapIdle,
    playerRecord?.profile.isInitialized,
    playerStateError,
    playerStateLoading,
  ]);

  React.useEffect(() => {
    if (isAuthenticated !== true || languageKnown) return;
    const timer = window.setTimeout(() => setWaitedForSave(true), SAVE_LANGUAGE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, languageKnown]);

  React.useEffect(() => {
    if (handledBootstrapRetryRef.current === bootstrapRetryToken) return;
    handledBootstrapRetryRef.current = bootstrapRetryToken;
    if (isAuthenticated === true) {
      applyBootstrapRuntimeState({ status: "loading" });
      void refreshPlayerState();
    }
  }, [applyBootstrapRuntimeState, bootstrapRetryToken, isAuthenticated, refreshPlayerState]);

  React.useEffect(() => {
    if (isAuthenticated !== true || isPublic || !needsWorldData) {
      defaultWorldLoadAttemptedRef.current = null;
      return;
    }

    if (currentWorld || noWorld || defaultWorldLoadAttemptedRef.current === location.pathname) {
      return;
    }

    defaultWorldLoadAttemptedRef.current = location.pathname;
    void loadWorld(HOME_WORLD);
  }, [currentWorld, isAuthenticated, isPublic, loadWorld, location.pathname, needsWorldData, noWorld]);

  React.useEffect(() => {
    // If auth status is still loading, do nothing yet
    if (isAuthenticated === null) {
      return;
    }

    if (!isAuthenticated && !isPublic) {
      navigate({ to: "/login", search: room || world ? { oauthCallback: room ? `/explore?room=${room}` : `/explore?world=${world}` } : {} });
      return;
    }

    if (isAuthenticated && matchPath(location.pathname, ONBOARDING_OPTIONAL_PATHS)) {
      return;
    }

    // Only run onboarding redirects when bootstrap is fully ready.
    if (isAuthenticated && bootstrapStatus === "ready") {
      const isOnLanding = location.pathname === "/landing";
      const forceResetOnboarding = isResetWorldOnboardingPending();

      if (forceResetOnboarding) {
        if (!isOnLanding && !isPublic) {
          navigate({ to: "/landing" });
        }
        return;
      }

      if (bootstrapProfileInitialized === false && !isOnLanding && !isPublic) {
        // Not initialized → force onboarding
        navigate({ to: "/landing", search: { room, world } });
      } else if (bootstrapProfileInitialized === true && isOnLanding) {
        // Already initialized → don't allow manual /landing access
        navigate(afterOnboarding({ room, world }));
      }
    }
  }, [bootstrapProfileInitialized, bootstrapStatus, isAuthenticated, isPublic, location.pathname, navigate, room, world]);

  React.useEffect(() => installMobileViewportMetrics(), []);

  const showAppDock = isSceneBackgroundRoute;

  // Show ChatInput on home page when in voice or text mode
  const showChatInput = isHomePage && isChatMode;
  const shouldShowAppDock = showAppDock && !showChatInput;
  const chatInputMode = chatMode === "off" ? "text" : chatMode;

  // Unified loading — everything in __root.tsx
  const authKnown = isAuthenticated !== null;
  const appReady = isPublic || (authKnown && (!isAuthenticated || languageKnown));
  const canRenderRouteContent = isPublic || (isAuthenticated === true && languageKnown);
  const isExploreLike = location.pathname === "/explore" || location.pathname === "/battle";

  return (
    <div
      className="app-viewport"
      id="app-viewport-root"
    >
      {/* Loading overlay */}
      {!appReady && (
        <div className="pointer-events-none fixed inset-0 z-[9999] flex items-center justify-center bg-black">
          <div className="relative flex items-center justify-center" style={{ width: 48, height: 48 }}>
            <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-white/20 border-t-white/80" />
            <div className="absolute inset-[-8px] rounded-full border-2 border-white/10 animate-ping [animation-duration:2s]" />
            <div className="absolute inset-[-8px] rounded-full border-2 border-white/5 animate-ping [animation-duration:2s] [animation-delay:0.6s]" />
          </div>
        </div>
      )}
      {showBackground && (
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "linear-gradient(#09091b55, #09091baa), url('/background.webp')" }} />
      )}
      {/* Content only renders after auth and the save resolve */}
      {canRenderRouteContent && needsWorldData && noWorld && <NoWorld />}
      {canRenderRouteContent && !(needsWorldData && noWorld) && (
        <>
          {isExploreLike ? (
            <div
              // The picture of a battle also stays behind the toolbar of Safari.
              className={`explore-content ${location.pathname === "/battle" ? "h-full!" : ""}`}
            >
              <Outlet />
              <BackgroundMusicPlayer />
            </div>
          ) : (
            <div className="app-content">
              {!isPublic && !isAdminRoute && <AccountBootstrapNotice />}
              <Outlet />
              <AnimatePresence>
                {shouldShowAppDock && <AppDock key="app-dock" />}
              </AnimatePresence>
              <AnimatePresence>
                {showChatInput && (
                  <ChatInput
                    key="chat-input"
                    mode={chatInputMode}
                    disabled={chatStreaming || !chatReady}
                    onSendMessage={handleSendMessage}
                    onStop={stopChat}
                  />
                )}
              </AnimatePresence>
              {!isAdminRoute && <BackgroundMusicPlayer />}
            </div>
          )}
          {!isAuthPage && (
            <>
              <GamePanel />
              <MapPanel />
            </>
          )}
        </>
      )}
    </div>
  );
}
