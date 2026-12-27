import { Link, type LinkProps, useNavigate } from "@tanstack/react-router";
import { CircleUserRound, Gamepad2, Home, Images, Settings } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useAppI18n } from "@/i18n/useAppI18n";
import { Dock, DockIcon } from "./ui/dock";

// NavLink component for active state detection
interface NavLinkProps extends Omit<LinkProps, "children"> {
  children: (isActive: boolean) => React.ReactNode;
  label: string;
}

// The names are wider than the round icons, so the five share the width of the Dock by their own width.
const ICON = "aspect-auto w-auto! flex-auto rounded-xl p-0! [&>div]:w-full";
const ITEM = "flex w-full cursor-pointer flex-col items-center whitespace-nowrap text-base leading-[18px]";

function NavLink({ children, label, ...props }: NavLinkProps) {
  return (
    <Link className={ITEM} {...props}>
      {({ isActive }: { isActive: boolean }) => <>{children(isActive)}<span className={isActive ? "text-amber-300" : "text-white/80"}>{label}</span></>}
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
  const navigate = useNavigate();
  const { t } = useAppI18n();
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
      className="bottom-nav app-dock"
      data-testid="bottom-nav-root"
      style={{ zIndex: 9999 }}
      initial={{ y: 100, opacity: 0 }}
      animate={isExiting ? { y: 100, opacity: 0 } : { y: 0, opacity: 1 }}
      exit={{ y: 100, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      onAnimationComplete={handleAnimationComplete}
    >
      <DockGradientDefs />

      <Dock clickFeedback>
        <DockIcon className={ICON}>
          <NavLink activeOptions={{ exact: true }} to="/" label={t("home.dock.home")}>
            {(isActive) => <Home style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
        <DockIcon className={ICON}>
          <NavLink to="/memories" label={t("home.dock.memories")}>
            {(isActive) => <Images style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
        <DockIcon id="dock-explore" className={ICON} onClick={handleGoExplore}>
          <button className={ITEM} type="button">
            <Gamepad2 className="origin-bottom scale-130" style={{ stroke: `url(#${GRADIENT_ID})` }} />
            <span className="text-white/80">{t("home.dock.explore")}</span>
          </button>
        </DockIcon>
        <DockIcon id="dock-me" className={ICON}>
          <NavLink to="/me" label={t("home.dock.me")}>
            {(isActive) => <CircleUserRound style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
        <DockIcon className={ICON}>
          <NavLink to="/settings" label={t("home.dock.settings")}>
            {(isActive) => <Settings style={{ stroke: getIconStroke(isActive) }} />}
          </NavLink>
        </DockIcon>
      </Dock>
    </motion.nav>
  );
}
