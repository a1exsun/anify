import { useNavigate } from "@tanstack/react-router";
import { CircleUserRound, Gamepad2, Home, Images, Settings } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useAppI18n } from "@/i18n/useAppI18n";
import { Dock, DockIcon } from "./ui/dock";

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
      <Dock>
        <DockIcon Icon={Home} label={t("home.dock.home")} to="/" />
        <DockIcon Icon={Images} label={t("home.dock.memories")} to="/memories" />
        <DockIcon Icon={Gamepad2} center id="dock-explore" label={t("home.dock.explore")} onClick={handleGoExplore} />
        <DockIcon Icon={CircleUserRound} id="dock-me" label={t("home.dock.me")} to="/me" />
        <DockIcon Icon={Settings} label={t("home.dock.settings")} to="/settings" />
      </Dock>
    </motion.nav>
  );
}
