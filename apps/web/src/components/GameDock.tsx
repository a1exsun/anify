import { useLocation, useNavigate } from "@tanstack/react-router";
import { Backpack, ClipboardList, Gamepad2, type LucideIcon, Map, Store, User } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useTownShop } from "@/hooks/useTownShop";
import { useAppI18n } from "@/i18n/useAppI18n";

import { isE2EMode } from "@/lib/e2e-mode";
import { cn } from "@/lib/utils";
import { usePanelStore } from "@/stores/panelStore";
import type { PanelType } from "@/types";

import { Dock, DockIcon } from "./ui/dock";

interface GameDockProps {
  /** Render in the page flow at full width instead of floating over the top edge. */
  inline?: boolean;
}

export function GameDock({ inline = false }: GameDockProps) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const draftId = useLocation({ select: ({ search, state }) => state.fromCreate ? search.room : undefined });
  const [isExiting, setIsExiting] = useState(false);
  const isE2E = isE2EMode();
  const openPanel = usePanelStore((state) => state.openPanel);
  const hasShop = useTownShop().length > 0;
  const activePanel = usePanelStore((state) => state.activePanel);

  /** The icon is 24px; the area around it that takes a tap is 44px. */
  const panelIcon = (type: PanelType, Icon: LucideIcon) => (
    <DockIcon>
      <button type="button" aria-label={t(`panel.game.${type}`)} onClick={() => openPanel(type)} className="relative flex size-full cursor-pointer items-center justify-center after:absolute after:-inset-2.5">
        <Icon style={{ stroke: activePanel === type ? "url(#game-dock-gradient)" : "white" }} />
      </button>
    </DockIcon>
  );

  const handleGoHome = () => {
    setIsExiting(true);
  };

  const handleAnimationComplete = () => {
    if (isExiting) {
      navigate(draftId ? { to: "/create/$draftId", params: { draftId } } : { to: "/" });
    }
  };

  return (
    <motion.nav
      className={inline ? undefined : "top-nav"}
      data-testid="game-top-nav-root"
      style={{ zIndex: 9999 }}
      initial={isE2E ? false : { y: -100, opacity: 0 }}
      animate={isExiting ? { y: -100, opacity: 0 } : { y: 0, opacity: 1 }}
      exit={{ y: -100, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      onAnimationComplete={handleAnimationComplete}
    >
      <svg height="0" style={{ position: "absolute" }} width="0">
        <defs>
          <linearGradient
            id="game-dock-gradient"
            gradientUnits="userSpaceOnUse"
            x1="12" x2="12" y1="2" y2="22"
          >
            <stop offset="11%" stopColor="#ffb60b" />
            <stop offset="55%" stopColor="#FFFF00" />
            <stop offset="88%" stopColor="#e5e4e2" />
            <stop offset="100%" stopColor="#FFFFFF" />
          </linearGradient>
        </defs>
      </svg>

      {/* On a phone six icons take the width of five, because the scene has a button of its own beside the Dock. */}
      <Dock className={cn(inline && "w-full justify-around", hasShop && "max-md:gap-2 max-md:px-0")} clickFeedback>
        {panelIcon('character', User)}
        {panelIcon('inventory', Backpack)}

        {/* Home - 回到首页 */}
        <DockIcon className="scale-130" onClick={handleGoHome}>
          <Gamepad2 style={{ stroke: "url(#game-dock-gradient)" }} />
        </DockIcon>

        {hasShop && panelIcon('shop', Store)}
        {panelIcon('tasks', ClipboardList)}
        {panelIcon('map', Map)}
      </Dock>
    </motion.nav>
  );
}
