import { Backpack, ClipboardList, Gamepad2, type LucideIcon, Map, Store, User } from "lucide-react";

import { useTownShop } from "@/hooks/useTownShop";
import { useAppI18n } from "@/i18n/useAppI18n";
import { usePanelStore } from "@/stores/panelStore";
import type { PanelType } from "@/types";

import { TopDock } from "./TopDock";
import { DockIcon } from "./ui/dock";

/** The Dock of an adventure. */
export function GameDock() {
  const { t } = useAppI18n();
  const { activePanel, openPanel } = usePanelStore();
  const hasShop = useTownShop().length > 0;

  const panelIcon = (type: PanelType, Icon: LucideIcon) => (
    <DockIcon Icon={Icon} active={activePanel === type} label={t(`panel.game.${type}`)} onClick={() => openPanel(type)} />
  );

  return (
    // On a phone six icons take the width of five.
    <TopDock className={hasShop ? "max-md:gap-2 max-md:px-0" : undefined}>
      {(home) => <>
        {panelIcon('character', User)}
        {panelIcon('inventory', Backpack)}
        <DockIcon Icon={Gamepad2} active center {...home} />
        {hasShop && panelIcon('shop', Store)}
        {panelIcon('tasks', ClipboardList)}
        {panelIcon('map', Map)}
      </>}
    </TopDock>
  );
}
