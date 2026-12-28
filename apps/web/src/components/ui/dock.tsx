import { Link, type LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { motion, type MotionValue, useMotionValue, useSpring, useTransform } from "motion/react";
import React, { useEffect, useRef, useState } from "react";

import { isMobileDevice } from "../../lib/deviceDetect";
import { cn } from "../../lib/utils";

interface DockProps {
  children: React.ReactNode;
  className?: string;
}

const ICON_SIZE = 40;
const MAGNIFICATION = 50;
const MAGNIFICATION_DISTANCE = 140;
const ACTIVE_GRADIENT_ID = "dock-icon-active";

function getIsMobileDockDevice() {
  if (typeof window === "undefined") {
    return false;
  }

  return isMobileDevice();
}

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
      ...props
    },
    ref,
  ) => {
    const [isMobile, setIsMobile] = useState(getIsMobileDockDevice);
    const mouseX = useMotionValue(Infinity);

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
            disableMagnification: isMobile,
            mouseX,
          });
        }

        return child;
      });

    return (
      <motion.div
        onMouseLeave={isMobile ? undefined : () => mouseX.set(Infinity)}
        onMouseMove={isMobile ? undefined : (e) => mouseX.set(e.pageX)}
        ref={ref}
        data-ui-feedback="off"
        {...props}
        className={cn(
          "relative mx-auto flex h-[58px] w-max items-center justify-center rounded-2xl p-2 gap-(--dock-gap) bg-white/[0.06] dark:bg-black/[0.42] backdrop-blur-[6px]",
          className,
        )}
      >
        <svg className="absolute" height="0" width="0">
          <defs>
            <linearGradient id={ACTIVE_GRADIENT_ID} gradientUnits="userSpaceOnUse" x1="12" x2="12" y1="2" y2="22">
              <stop offset="11%" stopColor="#ffb60b" />
              <stop offset="55%" stopColor="#FFFF00" />
              <stop offset="88%" stopColor="#e5e4e2" />
              <stop offset="100%" stopColor="#FFFFFF" />
            </linearGradient>
          </defs>
        </svg>
        <span style={borderStyle} />
        <span style={borderStyle2} />
        {renderChildren()}
      </motion.div>
    );
  },
);

Dock.displayName = "Dock";

interface DockIconProps {
  Icon: LucideIcon;
  /** Read by screen readers only: the Dock shows icons without names. */
  label: string;
  active?: boolean;
  /** The icon in the middle is larger. */
  center?: boolean;
  id?: string;
  onClick?: () => void;
  /** Makes the icon a link, which is active on its own page. */
  to?: LinkProps["to"];
  disableMagnification?: boolean;
  mouseX?: MotionValue<number>;
}

/** 40px round, and 44px for a tap. The press only makes the icon smaller. */
const CONTROL = "relative flex size-full cursor-pointer items-center justify-center rounded-full [-webkit-tap-highlight-color:transparent] after:absolute after:-inset-0.5 focus-visible:outline-2 focus-visible:outline-amber-200 [&>svg]:transition-[scale] [&>svg]:duration-150 active:[&>svg]:scale-90";

const DockIcon = ({ Icon, active = false, center = false, disableMagnification, id, label, mouseX, onClick, to }: DockIconProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const defaultMouseX = useMotionValue(Infinity);

  const distanceCalc = useTransform(mouseX ?? defaultMouseX, (val: number) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { width: 0, x: 0 };

    return val - bounds.x - bounds.width / 2;
  });

  const targetSize = disableMagnification ? ICON_SIZE : MAGNIFICATION;

  const sizeTransform = useTransform(distanceCalc, [-MAGNIFICATION_DISTANCE, 0, MAGNIFICATION_DISTANCE], [ICON_SIZE, targetSize, ICON_SIZE]);

  const scaleSize = useSpring(sizeTransform, {
    damping: 12,
    mass: 0.1,
    stiffness: 150,
  });

  const className = cn(CONTROL, center && "[&>svg]:scale-130 active:[&>svg]:scale-115");
  const icon = (isActive: boolean) => <Icon aria-hidden style={{ stroke: isActive ? `url(#${ACTIVE_GRADIENT_ID})` : "white" }} />;

  return (
    <motion.div className="shrink-0" id={id} ref={ref} style={{ height: scaleSize, width: scaleSize }}>
      {to
        ? <Link activeOptions={{ exact: to === "/" }} aria-label={label} className={className} to={to}>{({ isActive }) => icon(isActive)}</Link>
        : <button aria-label={label} className={className} onClick={onClick} type="button">{icon(active)}</button>}
    </motion.div>
  );
};

DockIcon.displayName = "DockIcon";

export { Dock, DockIcon };
