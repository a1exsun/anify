import { useEffect, useMemo, useState } from "react";

export interface AdventureStatusNotice {
  id: string;
  text: string;
  role?: "status" | "alert";
}

function AnimatedNotice({ id, text, role = "status" }: AdventureStatusNotice) {
  const characters = useMemo(() => Array.from(text), [text]);
  const highlightableIndexes = useMemo(
    () => characters.flatMap((character, index) => character.trim() ? [index] : []),
    [characters],
  );
  const characterOrder = useMemo(
    () => new Map(highlightableIndexes.map((index, order) => [index, order])),
    [highlightableIndexes],
  );
  const [highlightStep, setHighlightStep] = useState(0);
  useEffect(() => {
    if (highlightableIndexes.length <= 1) return;
    const interval = window.setInterval(() => {
      setHighlightStep((current) => (current + 1) % highlightableIndexes.length);
    }, 90);
    return () => window.clearInterval(interval);
  }, [highlightableIndexes.length]);
  const trailLength = 6;

  return (
    <p role={role} aria-atomic="true" data-testid={id} className="whitespace-pre-wrap text-base font-medium tracking-[0.08em] text-white/90">
      {characters.map((char, index) => {
        const highlightOrder = characterOrder.get(index);
        const highlightDistance = highlightOrder === undefined || highlightableIndexes.length === 0
          ? Number.POSITIVE_INFINITY
          : (highlightStep - highlightOrder + highlightableIndexes.length) % highlightableIndexes.length;
        const highlightStrength = highlightDistance >= trailLength ? 0 : 1 - highlightDistance / trailLength;
        const opacity = 0.28 + highlightStrength * 0.72;
        const glowStrength = highlightStrength * highlightStrength;
        return (
          <span
            key={`${char}-${index}`}
            className="transition-all duration-150"
            style={{
              color: `rgba(255,255,255,${opacity})`,
              textShadow: glowStrength > 0
                ? `0 0 ${8 + glowStrength * 10}px rgba(255,255,255,${0.15 + glowStrength * 0.33})`
                : "none",
            }}
          >
            {char === " " ? "\u00A0" : char}
          </span>
        );
      })}
    </p>
  );
}

export function AdventureStatusOverlay({ notices }: { notices: AdventureStatusNotice[] }) {
  if (notices.length === 0) return null;

  return (
    <div data-testid="adventure-status-overlay" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-950/42 px-6 backdrop-blur-sm">
      <div className="flex w-fit max-w-full flex-col items-center gap-3 px-6 py-5 text-center">
        {notices.map((notice) => <AnimatedNotice key={`${notice.id}:${notice.text}`} {...notice} />)}
      </div>
    </div>
  );
}
