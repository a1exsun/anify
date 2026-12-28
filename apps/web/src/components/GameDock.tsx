import { useNavigate } from "@tanstack/react-router";
import { Backpack, ClipboardList, Gamepad2, type LucideIcon, Map, Store, User } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useTriedDraft } from "@/create/useTriedDraft";
import { useTownShop } from "@/hooks/useTownShop";
import { useAppI18n } from "@/i18n/useAppI18n";

import { isE2EMode } from "@/lib/e2e-mode";
import { usePanelStore } from "@/stores/panelStore";
import type { PanelType } from "@/types";

import { Dock, DockIcon } from "./ui/dock";

interface GameDockProps {
  /** Render in the page flow instead of floating over the top edge. */
  inline?: boolean;
}

export function GameDock({ inline = false }: GameDockProps) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const draftId = useTriedDraft();
  const [isExiting, setIsExiting] = useState(false);
  const isE2E = isE2EMode();
  const openPanel = usePanelStore((state) => state.openPanel);
  const hasShop = useTownShop().length > 0;
  const activePanel = usePanelStore((state) => state.activePanel);

  const panelIcon = (type: PanelType, Icon: LucideIcon) => (
    <DockIcon Icon={Icon} active={activePanel === type} label={t(`panel.game.${type}`)} onClick={() => openPanel(type)} />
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
      {/* On a phone six icons take the width of five, because the scene has a button of its own beside the Dock. */}
      <Dock className={hasShop ? "max-md:gap-2 max-md:px-0" : undefined}>
        {panelIcon('character', User)}
        {panelIcon('inventory', Backpack)}

        {/* Home - 回到首页 */}
        <DockIcon Icon={Gamepad2} active center label={t(draftId ? "create.back" : "home.dock.home")} onClick={handleGoHome} />

        {hasShop && panelIcon('shop', Store)}
        {panelIcon('tasks', ClipboardList)}
        {panelIcon('map', Map)}
      </Dock>
    </motion.nav>
  );
}
