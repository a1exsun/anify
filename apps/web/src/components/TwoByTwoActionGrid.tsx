import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { useRef, type ReactNode } from "react";

import { LiquidGlass } from "@/components/ui/liquid-glass";

gsap.registerPlugin(useGSAP);

interface TwoByTwoActionGridItem {
  id: string;
  label: string;
  icon?: ReactNode;
  tone?: "default" | "danger";
}

interface TwoByTwoActionGridProps {
  items: TwoByTwoActionGridItem[];
  selectedId?: string | null;
  compact?: boolean;
  disabled?: boolean;
  onItemClick: (id: string) => void;
  topRightOverlay?: ReactNode;
  getItemTestId?: (id: string) => string | undefined;
}

export function TwoByTwoActionGrid({
  items,
  selectedId,
  compact = false,
  disabled = false,
  onItemClick,
  topRightOverlay,
  getItemTestId,
}: TwoByTwoActionGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<gsap.core.Timeline | null>(null);
  const reduceMotionRef = useRef(false);
  const itemIds = JSON.stringify(items.map(({ id }) => id));

  useGSAP(() => {
    if (!compact) return;
    const media = gsap.matchMedia();
    media.add({ reduce: "(prefers-reduced-motion: reduce)", motion: "(prefers-reduced-motion: no-preference)" }, (context) => {
      reduceMotionRef.current = !!context.conditions?.reduce;
      if (reduceMotionRef.current) animationRef.current?.progress(1);
    });
    return () => media.revert();
  }, { scope: containerRef, dependencies: [compact], revertOnUpdate: true });

  useGSAP(() => {
    // Keep the current widths when interrupted; useGSAP reverts styles on unmount.
    animationRef.current?.kill();
    if (!compact || !containerRef.current) return;
    const reduced = reduceMotionRef.current;
    const timeline = gsap.timeline({ defaults: { duration: reduced ? 0 : 0.5, ease: "power3.out" } });
    animationRef.current = timeline;
    containerRef.current.querySelectorAll<HTMLElement>("[data-chat-selector]").forEach((item) => {
      const selected = item.dataset.chatSelector === selectedId;
      const label = item.querySelector("[data-chat-label]");
      const glow = item.querySelector("[data-chat-glow]");
      const sheen = item.querySelector("[data-chat-sheen]");
      timeline.to(item, { flexGrow: selected ? 1 : 0 }, 0);
      timeline.to(glow, { opacity: selected ? 1 : 0 }, 0);
      timeline.to(label, {
        opacity: selected ? 1 : 0,
        y: reduced || selected ? 0 : 6,
        duration: reduced ? 0 : 0.24,
      }, !reduced && selected ? 0.08 : 0);
      timeline.set(sheen, { xPercent: -100, opacity: 0 }, 0);
      if (selected && !reduced) {
        timeline.to(sheen, { xPercent: 100, duration: 0.7 }, 0.08)
          .to(sheen, { opacity: 1, duration: 0.12 }, 0.08)
          .to(sheen, { opacity: 0, duration: 0.2 }, 0.58);
      }
    });
  }, { scope: containerRef, dependencies: [compact, selectedId, itemIds] });

  if (items.length === 0) return null;

  return (
    <div ref={containerRef} className="relative" data-ui-feedback={compact ? "off" : undefined}>
      {topRightOverlay ? (
        <div className="pointer-events-none absolute right-2 top-2 z-10">
          {topRightOverlay}
        </div>
      ) : null}
      <div className={`${compact ? "flex flex-nowrap gap-2" : "grid grid-cols-2 gap-1.5"} ${topRightOverlay ? "pt-12" : ""}`}>
        {items.map(({ id, icon, label, tone = "default" }) => (
          <div
            key={id}
            className={`${compact ? `relative min-w-[42px] shrink-0 basis-[42px] ${selectedId === id ? "grow" : "grow-0"}` : ""} ${disabled ? "pointer-events-none opacity-50" : ""}`}
            data-testid={getItemTestId?.(id)}
            data-chat-selector={compact ? id : undefined}
          >
            {compact && (
              <div
                aria-hidden="true"
                data-chat-glow
                className="pointer-events-none absolute inset-0 rounded-[16px] opacity-0 shadow-(--glass-shadow-selected)"
              />
            )}
            <LiquidGlass
              cornerRadius={16}
              padding={compact && selectedId !== id ? "8px" : "8px 12px"}
              fullWidth
              className="min-h-[42px]"
              onClick={() => onItemClick(id)}
              backgroundColor={
                selectedId === id
                  ? "var(--glass-bg-selected)"
                  : tone === "danger"
                    ? "rgba(239, 68, 68, 0.08)"
                    : undefined
              }
            >
              <div className="flex h-[26px] min-w-0 items-center justify-center gap-2">
                {icon ? (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {icon}
                  </span>
                ) : null}
                <span
                  data-chat-label={compact ? "" : undefined}
                  className={`${compact && selectedId !== id ? "sr-only" : "truncate"} text-base font-medium leading-none ${
                    tone === "danger" ? "text-red-200/80" : "text-white/80"
                  }`}
                >
                  {label}
                </span>
              </div>
            </LiquidGlass>
            {compact && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[16px]">
                <div
                  data-chat-sheen
                  className="absolute inset-0 opacity-0 bg-[linear-gradient(110deg,transparent_20%,rgba(165,180,252,0.12)_40%,rgba(255,255,255,0.3)_50%,rgba(196,181,253,0.12)_60%,transparent_80%)]"
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
