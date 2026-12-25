import { useGSAP } from "@gsap/react";
import { cva, type VariantProps } from "class-variance-authority";
import { gsap } from "gsap";
import { motion, type MotionProps, type MotionValue, useMotionValue, useSpring, useTransform } from "motion/react";
import React, { type PropsWithChildren, useEffect, useRef, useState } from "react";

import { isMobileDevice } from "../../lib/deviceDetect";
import { cn } from "../../lib/utils";

gsap.registerPlugin(useGSAP);

export interface DockProps extends VariantProps<typeof dockVariants> {
  children: React.ReactNode;
  className?: string;
  clickFeedback?: boolean;
  direction?: "bottom" | "middle" | "top";
  disableMagnification?: boolean;
  iconDistance?: number;
  iconMagnification?: number;
  iconSize?: number;
}

const DEFAULT_SIZE = 40;
const DEFAULT_MAGNIFICATION = 60;
const DEFAULT_DISTANCE = 140;
const DEFAULT_DISABLEMAGNIFICATION = false;

function getIsMobileDockDevice() {
  if (typeof window === "undefined") {
    return false;
  }

  return isMobileDevice();
}

const dockVariants = cva(
  "relative mx-auto flex h-[58px] w-max items-center justify-center rounded-2xl p-2 gap-4 md:gap-8 lg:gap-12 bg-white/[0.06] dark:bg-black/[0.42] backdrop-blur-[6px]",
);

const borderStyle: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  borderRadius: "inherit",
  padding: "1.5px",
  background:
    "linear-gradient(135deg, transparent 0%, var(--glass-border-soft) 33%, var(--glass-border-strong) 66%, transparent 100%)",
  mask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  maskComposite: "exclude",
  WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  WebkitMaskComposite: "xor",
  pointerEvents: "none",
  mixBlendMode: "screen",
  opacity: 0.2,
};

const borderStyle2: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  borderRadius: "inherit",
  padding: "1.5px",
  background:
    "linear-gradient(135deg, transparent 0%, var(--glass-border-strong) 33%, var(--glass-border-strong) 66%, transparent 100%)",
  mask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  maskComposite: "exclude",
  WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  WebkitMaskComposite: "xor",
  pointerEvents: "none",
  mixBlendMode: "overlay",
};

const Dock = React.forwardRef<HTMLDivElement, DockProps>(
  (
    {
      children,
      className,
      clickFeedback = false,
      direction = "middle",
      disableMagnification = DEFAULT_DISABLEMAGNIFICATION,
      iconDistance = DEFAULT_DISTANCE,
      iconMagnification = DEFAULT_MAGNIFICATION,
      iconSize = DEFAULT_SIZE,
      ...props
    },
    ref,
  ) => {
    const [isMobile, setIsMobile] = useState(getIsMobileDockDevice);
    const mouseX = useMotionValue(Infinity);
    const shouldDisableHoverEffects = disableMagnification || isMobile;

    useEffect(() => {
      if (typeof window === "undefined") {
        return undefined;
      }

      const syncIsMobile = () => {
        const nextIsMobile = getIsMobileDockDevice();
        setIsMobile((prevIsMobile) => (prevIsMobile === nextIsMobile ? prevIsMobile : nextIsMobile));
      };

      syncIsMobile();
      window.addEventListener("resize", syncIsMobile);

      return () => window.removeEventListener("resize", syncIsMobile);
    }, []);

    const renderChildren = () =>
      React.Children.map(children, (child) => {
        if (React.isValidElement<DockIconProps>(child) && child.type === DockIcon) {
          return React.cloneElement(child, {
            ...child.props,
            clickFeedback,
            disableMagnification: shouldDisableHoverEffects,
            distance: iconDistance,
            magnification: iconMagnification,
            mouseX,
            size: iconSize,
          });
        }

        return child;
      });

    return (
      <motion.div
        onMouseLeave={shouldDisableHoverEffects ? undefined : () => mouseX.set(Infinity)}
        onMouseMove={shouldDisableHoverEffects ? undefined : (e) => mouseX.set(e.pageX)}
        ref={ref}
        {...props}
        className={cn(dockVariants({ className }), {
          "items-center": direction === "middle",
          "items-end": direction === "bottom",
          "items-start": direction === "top",
        })}
      >
        <span style={borderStyle} />
        <span style={borderStyle2} />
        {renderChildren()}
      </motion.div>
    );
  },
);

Dock.displayName = "Dock";

export interface DockIconProps extends Omit<MotionProps & React.HTMLAttributes<HTMLDivElement>, "children"> {
  children?: React.ReactNode;
  className?: string;
  clickFeedback?: boolean;
  disableMagnification?: boolean;
  distance?: number;
  magnification?: number;
  mouseX?: MotionValue<number>;
  props?: PropsWithChildren;
  size?: number;
}

const DockIcon = ({
  children,
  className,
  clickFeedback = false,
  disableMagnification,
  distance = DEFAULT_DISTANCE,
  magnification = DEFAULT_MAGNIFICATION,
  mouseX,
  size = DEFAULT_SIZE,
  onClickCapture,
  ...props
}: DockIconProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLSpanElement>(null);
  const sheenRef = useRef<HTMLSpanElement>(null);
  const clickAnimationRef = useRef<gsap.core.Timeline | null>(null);
  const padding = Math.max(6, size * 0.2);
  const defaultMouseX = useMotionValue(Infinity);

  const distanceCalc = useTransform(mouseX ?? defaultMouseX, (val: number) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { width: 0, x: 0 };

    return val - bounds.x - bounds.width / 2;
  });

  const targetSize = disableMagnification ? size : magnification;

  const sizeTransform = useTransform(distanceCalc, [-distance, 0, distance], [size, targetSize, size]);

  const scaleSize = useSpring(sizeTransform, {
    damping: 12,
    mass: 0.1,
    stiffness: 150,
  });

  useGSAP(() => {
    if (!clickFeedback) return;
    const media = gsap.matchMedia();
    media.add({ reduce: "(prefers-reduced-motion: reduce)", motion: "(prefers-reduced-motion: no-preference)" }, (context) => {
      const timeline = gsap.timeline({ paused: true, defaults: { ease: "power3.out" } });
      clickAnimationRef.current = timeline;
      timeline.fromTo(glowRef.current, { opacity: 0 }, { opacity: 0.9, duration: 0.12 }, 0)
        .to(glowRef.current, { opacity: 0, duration: 0.45 }, 0.25);
      if (!context.conditions?.reduce) {
        timeline.to(contentRef.current, { scale: 0.88, y: 1, duration: 0.09 }, 0)
          .to(contentRef.current, { scale: 1, y: 0, duration: 0.48, ease: "back.out(2.4)" }, 0.09)
          .fromTo(sheenRef.current, { xPercent: -100, opacity: 0 }, { xPercent: 100, duration: 0.65 }, 0.04)
          .to(sheenRef.current, { opacity: 1, duration: 0.12 }, 0.04)
          .to(sheenRef.current, { opacity: 0, duration: 0.2 }, 0.49);
      }
      return () => { clickAnimationRef.current = null; };
    });
    return () => media.revert();
  }, { scope: ref, dependencies: [clickFeedback], revertOnUpdate: true });

  return (
    <motion.div
      className={cn(
        "flex aspect-square cursor-pointer items-center justify-center rounded-full",
        clickFeedback && "relative",
        disableMagnification && "hover:bg-muted-foreground transition-colors",
        className,
      )}
      ref={ref}
      style={{ height: scaleSize, padding, width: scaleSize }}
      data-ui-feedback={clickFeedback ? "off" : undefined}
      {...props}
      onClickCapture={(event) => {
        // Replay the context-owned timeline without delaying the button or link action.
        clickAnimationRef.current?.restart();
        onClickCapture?.(event);
      }}
    >
      {clickFeedback && (
        <>
          <span
            ref={glowRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] bg-indigo-200/15 opacity-0 shadow-[0_0_20px_rgba(165,180,252,0.3),inset_0_0_0_1px_rgba(224,231,255,0.35)]"
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
            <span
              ref={sheenRef}
              className="absolute inset-0 opacity-0 bg-[linear-gradient(110deg,transparent_20%,rgba(165,180,252,0.12)_40%,rgba(255,255,255,0.3)_50%,rgba(196,181,253,0.12)_60%,transparent_80%)]"
            />
          </span>
        </>
      )}
      <div ref={contentRef}>{children}</div>
    </motion.div>
  );
};

DockIcon.displayName = "DockIcon";

export { Dock, DockIcon, dockVariants };
