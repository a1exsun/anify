import { useNavigate } from "@tanstack/react-router";
import { Backpack, ClipboardList, Gamepad2, Map, User } from "lucide-react";
import { motion } from "motion/react";
import { useContext, useState } from "react";

import { useAppI18n } from "../i18n/useAppI18n.ts";
import { Slots } from "../slots.tsx";
import { usePanelStore } from "../stores/panelStore.ts";
import type { PanelType } from "../types/interaction.ts";

interface GameDockProps {
  /** Render in the page flow at full width instead of floating over the top edge. */
  inline?: boolean;
  onCenterClick?: () => void;
}

export function GameDock({ inline = false, onCenterClick }: GameDockProps) {
  const { t } = useAppI18n();
  const { Dock, DockIcon } = useContext(Slots);
  const navigate = useNavigate();
  const [isExiting, setIsExiting] = useState(false);
  const openPanelStore = usePanelStore((state) => state.openPanel);
  const activePanel = usePanelStore((state) => state.activePanel);

  const openPanel = (type: PanelType) => {
    openPanelStore(type);
  };

  const iconStroke = (panelType: PanelType) =>
    activePanel?.panelType === panelType ? "url(#game-dock-gradient)" : "white";

  const handleGoHome = () => {
    setIsExiting(true);
  };

  const handleCenterClick = () => {
    if (onCenterClick) {
      onCenterClick();
      return;
    }
    handleGoHome();
  };

  const handleAnimationComplete = () => {
    if (isExiting) {
      navigate({ to: "/" });
    }
  };

  return (
    <motion.nav
      className={inline ? undefined : "top-nav"}
      data-testid="game-top-nav-root"
      style={{ zIndex: 9999 }}
      initial={{ y: -100, opacity: 0 }}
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

      <Dock className={inline ? "w-full justify-around" : undefined} direction="middle" iconMagnification={50} clickFeedback>
        {/* Character - 角色 */}
        <DockIcon>
          <button type="button" aria-label={t("panel.game.character")} onClick={() => openPanel('character')} className="flex size-full items-center justify-center cursor-pointer">
            <User style={{ stroke: iconStroke('character') }} />
          </button>
        </DockIcon>

        {/* Inventory - 背包 */}
        <DockIcon>
          <button type="button" aria-label={t("panel.game.inventory")} onClick={() => openPanel('inventory')} className="flex size-full items-center justify-center cursor-pointer">
            <Backpack style={{ stroke: iconStroke('inventory') }} />
          </button>
        </DockIcon>

        {/* Home - 回到首页 */}
        <DockIcon className="scale-130" onClick={handleCenterClick}>
          <button type="button" aria-label={t("dock.home")} className="flex size-full cursor-pointer items-center justify-center">
            <Gamepad2 style={{ stroke: "url(#game-dock-gradient)" }} />
          </button>
        </DockIcon>

        {/* Tasks - 任务 */}
        <DockIcon>
          <button type="button" aria-label={t("panel.game.tasks")} onClick={() => openPanel('tasks')} className="flex size-full items-center justify-center cursor-pointer">
            <ClipboardList style={{ stroke: iconStroke('tasks') }} />
          </button>
        </DockIcon>

        {/* Map - 地图 */}
        <DockIcon>
          <button type="button" aria-label={t("panel.game.map")} onClick={() => openPanel('map')} className="flex size-full items-center justify-center cursor-pointer">
            <Map style={{ stroke: iconStroke('map') }} />
          </button>
        </DockIcon>
      </Dock>
    </motion.nav>
  );
}
