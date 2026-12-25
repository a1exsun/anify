import { Link, type LinkProps, useNavigate } from "@tanstack/react-router";
import { CircleUserRound, Gamepad2, Home, Images, Settings } from "lucide-react";
import { motion } from "motion/react";
import { useContext, useState } from "react";

import { useAppI18n } from "../i18n/useAppI18n.ts";
import { Slots } from "../slots.tsx";

// NavLink component for active state detection
interface NavLinkProps extends Omit<LinkProps, "children"> {
  children: (isActive: boolean) => React.ReactNode;
}

function NavLink({ children, ...props }: NavLinkProps) {
  return (
    <Link className="flex size-full items-center justify-center" {...props}>
      {({ isActive }: { isActive: boolean }) => children(isActive)}
    </Link>
  );
}

// SVG gradient definition for active icons
const GRADIENT_ID = "dock-icon-gradient";
const GRADIENT_ACTIVE_ID = "dock-icon-gradient-active";

function DockGradientDefs() {
  return (
    <svg height="0" width="0" style={{ position: "absolute" }}>
      <defs>
        {/* Default white gradient for inactive icons */}
        <linearGradient id={GRADIENT_ID} gradientUnits="userSpaceOnUse" x1="12" x2="12" y1="2" y2="22">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0.8)" />
          <stop offset="100%" stopColor="rgba(255, 255, 255, 0.6)" />
        </linearGradient>
        {/* Active gradient with gold highlight effect */}
        <linearGradient id={GRADIENT_ACTIVE_ID} gradientUnits="userSpaceOnUse" x1="12" x2="12" y1="2" y2="22">
          <stop offset="11%" stopColor="#ffb60b" />
          <stop offset="55%" stopColor="#FFFF00" />
          <stop offset="88%" stopColor="#e5e4e2" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// Helper to get stroke style based on active state
function getIconStroke(isActive: boolean) {
  return isActive ? `url(#${GRADIENT_ACTIVE_ID})` : `url(#${GRADIENT_ID})`;
}

export function AppDock() {
  const { t } = useAppI18n();
  const { Dock, DockIcon } = useContext(Slots);
  const navigate = useNavigate();
  const [isExiting, setIsExiting] = useState(false);

  const handleGoExplore = () => {
    setIsExiting(true);
  };

  const handleAnimationComplete = () => {
    if (isExiting) {
      navigate({ to: "/explore" });
    }
  };

  return (
    <motion.nav
      className="bottom-nav"
      data-testid="bottom-nav-root"
      style={{ zIndex: 9999 }}
      initial={{ y: 100, opacity: 0 }}
      animate={isExiting ? { y: 100, opacity: 0 } : { y: 0, opacity: 1 }}
      exit={{ y: 100, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      onAnimationComplete={handleAnimationComplete}
    >
      <DockGradientDefs />

      <Dock direction="middle" iconMagnification={50} clickFeedback>
        <DockIcon>
          <NavLink activeOptions={{ exact: true }} aria-label={t("dock.home")} to="/">
            {(isActive) => <Home style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
        <DockIcon>
          <NavLink aria-label={t("dock.memories")} to="/memories">
            {(isActive) => <Images style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
        <DockIcon id="dock-explore" className="scale-130" onClick={handleGoExplore}>
          <button type="button" aria-label={t("dock.explore")} className="flex size-full cursor-pointer items-center justify-center">
            <Gamepad2 style={{ stroke: `url(#${GRADIENT_ID})` }} />
          </button>
        </DockIcon>
        <DockIcon id="dock-me">
          <NavLink aria-label={t("dock.me")} to="/me">
            {(isActive) => <CircleUserRound style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
        <DockIcon>
          <NavLink aria-label={t("dock.settings")} to="/settings">
            {(isActive) => <Settings style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
      </Dock>
    </motion.nav>
  );
}
