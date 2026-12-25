import { useEffect, useLayoutEffect, useRef } from "react";

import type { EarlierHistory } from "@/hooks/useCodexConversation";
import { useAppI18n } from "@/i18n/useAppI18n";

/** The part of the page that scrolls a list of messages. */
export function messageViewport(element: HTMLElement): HTMLElement {
  return element.closest<HTMLElement>(".overflow-y-auto")!;
}

interface EarlierMessagesProps {
  earlier: EarlierHistory;
  /** Whether the page has put the messages where the player starts to read. */
  ready?: boolean;
  onShift?: (distance: number) => void;
}

/**
 * Reads the next older page once the player comes near the top. It stands before the first message, as its sibling,
 * in a column with `gap-3`, and has the same height while it waits, loads and explains a failure.
 */
export function EarlierMessages({ earlier, ready = true, onShift }: EarlierMessagesProps) {
  const { t } = useAppI18n();
  const { cursor, error, load, loading } = earlier;
  const markerRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<{ message: HTMLElement; distance: number } | null>(null);

  // Safari does not keep the place of the reader when something is added above it.
  useLayoutEffect(() => {
    const marker = markerRef.current!;
    // The adventure may give its first message a margin, which it accounts for itself.
    const distanceTo = (message: HTMLElement) => message.offsetTop - marker.offsetTop - (parseFloat(message.style.marginTop) || 0);
    const first = firstRef.current;
    const shift = first?.message.isConnected ? distanceTo(first.message) - first.distance : 0;
    if (shift) {
      messageViewport(marker).scrollTop += shift;
      onShift?.(shift);
    }
    const message = marker.nextElementSibling as HTMLElement | null;
    firstRef.current = message && { message, distance: distanceTo(message) };
  });

  const waiting = ready && cursor !== null && !loading && !error;
  useEffect(() => {
    if (!waiting) return;
    const marker = markerRef.current!;
    // A new observer reports at once, so a page that leaves the reader near the top is followed by the next one.
    const observer = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) void load(); }, {
      root: messageViewport(marker), rootMargin: "200px 0px 0px",
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, [load, waiting]);

  return (
    <div
      ref={markerRef}
      className={cursor === null ? "-mb-3" : "flex min-h-20 shrink-0 items-center justify-center gap-3 text-base text-white/60"}
      data-testid="earlier-messages"
      role="status"
    >
      {loading && (
        <>
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400/50" />
          <span className="italic">{t("home.loadingEarlier")}</span>
        </>
      )}
      {error && (
        <>
          <span className="min-w-0 leading-6 [overflow-wrap:anywhere]">{t("home.earlierFailed", { reason: error })}</span>
          <button
            className="min-h-11 shrink-0 rounded-xl border border-white/20 bg-white/10 px-4 font-medium text-white transition hover:bg-white/15"
            onClick={() => void load()}
            type="button"
          >
            {t("common.retry")}
          </button>
        </>
      )}
    </div>
  );
}
