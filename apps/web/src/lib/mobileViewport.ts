type Cleanup = () => void;

const noopCleanup: Cleanup = () => {};

function isIPhoneSafari(): boolean {
  const ua = navigator.userAgent;
  const isIPhone = /iPhone/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/i.test(ua);
  const safariVersion = parseInt(/Version\/(\d+)/.exec(ua)?.[1] || "0", 10);

  return isIPhone && isSafari && safariVersion >= 15;
}

function measureCssHeight(value: string): number {
  const container = document.createElement("div");
  const probe = document.createElement("div");

  container.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;inset:0";
  probe.style.height = value;
  container.appendChild(probe);
  document.body.appendChild(container);

  const height = probe.getBoundingClientRect().height;

  document.body.removeChild(container);

  return height;
}

function isScrollableElement(el: Element | null): boolean {
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollable = overflowY === "auto" || overflowY === "scroll";

    if (isScrollable && el.scrollHeight > el.clientHeight) {
      return true;
    }

    el = el.parentElement;
  }

  return false;
}

function installIPhoneSafariLock(): Cleanup {
  if (!isIPhoneSafari()) {
    return noopCleanup;
  }

  let restoreTimer: ReturnType<typeof setTimeout> | null = null;
  let rafId: number | null = null;
  let isKeyboardOpen = false;
  let scrollTarget = 62;
  let initialViewportHeight = 0;
  const visualViewport = window.visualViewport;

  const lvh = measureCssHeight("100lvh") || measureCssHeight("100vh");
  const dvh = measureCssHeight("100dvh") || measureCssHeight("100vh");
  const diff = Math.max(0, lvh - dvh);
  const isLargeBar = diff >= 108;
  const blurOffset = isLargeBar ? 106 : 120;

  scrollTarget = isLargeBar ? 122 : 62;
  initialViewportHeight = visualViewport?.height ?? window.innerHeight;

  document.documentElement.style.setProperty("--ios-scroll-target", `${scrollTarget}px`);
  document.documentElement.style.setProperty("--ios-blur-offset", `${blurOffset}px`);
  document.documentElement.style.setProperty("--ios-lvh", `${lvh}px`);

  document.documentElement.classList.add("is-iphone-safari");
  // iPhone Safari needs the address-bar collapse scroll before overflow is locked.
  window.scrollTo(0, scrollTarget);
  document.documentElement.classList.add("scroll-locked");
  rafId = requestAnimationFrame(() => {
    window.dispatchEvent(new Event("resize"));
  });

  const preventScroll = (event: TouchEvent) => {
    if (event.target instanceof Element && isScrollableElement(event.target)) {
      return;
    }

    event.preventDefault();
  };

  const restoreScrollAfterKeyboardClose = () => {
    if (!visualViewport) {
      return;
    }

    const heightDiff = initialViewportHeight - visualViewport.height;
    const keyboardNowOpen = heightDiff > 150;

    if (keyboardNowOpen && !isKeyboardOpen) {
      isKeyboardOpen = true;

      if (restoreTimer) {
        clearTimeout(restoreTimer);
        restoreTimer = null;
      }
    } else if (!keyboardNowOpen && isKeyboardOpen) {
      isKeyboardOpen = false;
      restoreTimer = setTimeout(() => {
        window.scrollTo({ top: scrollTarget, behavior: "instant" });
      }, 100);
    }
  };

  document.addEventListener("touchmove", preventScroll, { passive: false });
  visualViewport?.addEventListener("resize", restoreScrollAfterKeyboardClose);

  return () => {
    document.documentElement.classList.remove("is-iphone-safari", "scroll-locked");
    document.removeEventListener("touchmove", preventScroll);
    visualViewport?.removeEventListener("resize", restoreScrollAfterKeyboardClose);

    if (restoreTimer) {
      clearTimeout(restoreTimer);
    }

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
    }
  };
}

export function installMobileViewportMetrics(): Cleanup {
  if (typeof window === "undefined") {
    return noopCleanup;
  }

  const rootStyle = document.documentElement.style;

  const syncViewportMetrics = () => {
    const visualViewport = window.visualViewport;
    const viewportHeight = visualViewport?.height ?? window.innerHeight;
    const keyboardInset = visualViewport
      ? Math.max(0, window.innerHeight - visualViewport.height - visualViewport.offsetTop)
      : 0;

    rootStyle.setProperty("--mobile-viewport-height", `${Math.round(viewportHeight)}px`);
    rootStyle.setProperty("--keyboard-inset-bottom", `${Math.round(keyboardInset)}px`);
  };

  syncViewportMetrics();

  let iphoneSafariCleanup: Cleanup = noopCleanup;
  let iosInstallTimer: ReturnType<typeof setTimeout>;
  // The lock keeps the height and the scroll position of one orientation, so a turn of the phone needs a new one.
  const lockIPhoneSafari = (delay: number) => {
    clearTimeout(iosInstallTimer);
    iosInstallTimer = setTimeout(() => {
      iphoneSafariCleanup();
      iphoneSafariCleanup = installIPhoneSafariLock();
    }, delay);
  };
  lockIPhoneSafari(100);
  // Safari puts back its own scroll position when the turn ends, about 400ms after this event.
  const lockAfterTurn = () => lockIPhoneSafari(600);
  const visualViewport = window.visualViewport;

  window.addEventListener("orientationchange", lockAfterTurn);
  window.addEventListener("resize", syncViewportMetrics);

  if (visualViewport) {
    visualViewport.addEventListener("resize", syncViewportMetrics);
    visualViewport.addEventListener("scroll", syncViewportMetrics);
  }

  return () => {
    clearTimeout(iosInstallTimer);
    iphoneSafariCleanup();

    window.removeEventListener("orientationchange", lockAfterTurn);
    window.removeEventListener("resize", syncViewportMetrics);

    if (visualViewport) {
      visualViewport.removeEventListener("resize", syncViewportMetrics);
      visualViewport.removeEventListener("scroll", syncViewportMetrics);
    }

    document.documentElement.classList.remove("is-iphone-safari", "scroll-locked");
    rootStyle.removeProperty("--keyboard-inset-bottom");
    rootStyle.removeProperty("--mobile-viewport-height");
    rootStyle.removeProperty("--ios-scroll-target");
    rootStyle.removeProperty("--ios-blur-offset");
    rootStyle.removeProperty("--ios-lvh");
  };
}
