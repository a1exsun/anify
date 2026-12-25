import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { useRef } from "react";
import { createPortal } from "react-dom";

gsap.registerPlugin(useGSAP);

const CONTROL_SELECTOR = 'button, a[href], [role="button"], [role="tab"], [data-ui-feedback]';

/**
 * Shared click feedback, including modal portals. Custom controls opt in with
 * data-ui-feedback="glass"; "subtle" skips the sweep, and "off" excludes a subtree.
 * Only the decorative layer animates, so existing layout and transforms stay owned by controls.
 */
export function InteractionFeedback({ routeKey }: { routeKey: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add({ reduce: "(prefers-reduced-motion: reduce)", motion: "(prefers-reduced-motion: no-preference)" }, (context) => {
      const root = rootRef.current!;
      const frame = frameRef.current!;
      const sheen = sheenRef.current!;
      const reduced = !!context.conditions?.reduce;
      let activeControl: HTMLElement | null = null;
      const animation = gsap.timeline({
        paused: true,
        defaults: { ease: "power3.out" },
        onUpdate: () => {
          if (activeControl && !activeControl.isConnected) hide();
        },
        onComplete: hide,
      });
      animation.fromTo(frame, { opacity: 0, scale: reduced ? 1 : 0.97 }, { opacity: 1, scale: 1, duration: 0.12 }, 0)
        .to(frame, { opacity: 0, duration: reduced ? 0.2 : 0.4 }, reduced ? 0.12 : 0.24);
      if (!reduced) {
        animation.fromTo(sheen, { xPercent: -100 }, { xPercent: 100, duration: 0.6 }, 0);
      }

      function hide() {
        activeControl = null;
        animation.pause(0);
        root.style.display = "none";
      }

      function handleClick(event: MouseEvent) {
        if (event.button !== 0 || !(event.target instanceof Element)) return;
        if (event.target.closest('input, textarea, select, [contenteditable="true"], video[controls], audio[controls]')) return;
        const control = event.target.closest<HTMLElement>(CONTROL_SELECTOR);
        if (!control || control.closest('[data-ui-feedback="off"], :disabled, [aria-disabled="true"], [inert]')) return;
        const controlStyle = getComputedStyle(control);
        if (controlStyle.pointerEvents === "none" || controlStyle.visibility === "hidden") return;
        // Inline prose links keep their existing text interaction.
        if (control.tagName === "A" && controlStyle.display === "inline" && !control.dataset.uiFeedback) return;
        const surface = control.querySelector<HTMLElement>("[data-ui-surface]") ?? control;
        const rect = surface.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) return;
        const radius = getComputedStyle(surface).borderRadius;
        const subtle = reduced || control.dataset.uiFeedback === "subtle";

        hide();
        activeControl = control;
        Object.assign(root.style, {
          display: "block",
          left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
          borderRadius: radius,
        });
        sheen.style.visibility = subtle ? "hidden" : "visible";
        root.dataset.feedbackStyle = subtle ? "subtle" : "glass";
        animation.restart();
      }

      document.addEventListener("click", handleClick, true);
      document.addEventListener("scroll", hide, true);
      window.addEventListener("resize", hide);
      window.visualViewport?.addEventListener("resize", hide);
      window.visualViewport?.addEventListener("scroll", hide);
      return () => {
        hide();
        document.removeEventListener("click", handleClick, true);
        document.removeEventListener("scroll", hide, true);
        window.removeEventListener("resize", hide);
        window.visualViewport?.removeEventListener("resize", hide);
        window.visualViewport?.removeEventListener("scroll", hide);
      };
    });
    return () => media.revert();
  }, { scope: rootRef, dependencies: [routeKey], revertOnUpdate: true });

  return createPortal(
    <div ref={rootRef} aria-hidden="true" className="pointer-events-none fixed hidden z-[10050]" data-testid="ui-interaction-feedback">
      <div
        ref={frameRef}
        className="absolute inset-0 overflow-hidden rounded-[inherit] bg-indigo-200/10 opacity-0 shadow-[0_0_18px_rgba(165,180,252,0.22),inset_0_0_0_1px_rgba(224,231,255,0.35)]"
      >
        <div
          ref={sheenRef}
          className="absolute inset-0 bg-[linear-gradient(110deg,transparent_20%,rgba(165,180,252,0.08)_40%,rgba(255,255,255,0.24)_50%,rgba(196,181,253,0.08)_60%,transparent_80%)]"
        />
      </div>
    </div>,
    document.body,
  );
}
