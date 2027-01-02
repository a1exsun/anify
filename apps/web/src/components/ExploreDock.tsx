import { Backpack, Home, type LucideIcon, Map, Settings, User } from "lucide-react";

import { useAppI18n } from "@/i18n/useAppI18n";
import { usePanelStore } from "@/stores/panelStore";
import type { PanelType } from "@/types";

import { TopDock } from "./TopDock";
import { DockIcon } from "./ui/dock";

/** The Dock of the apartment. Every panel opens over the scene, which would start anew after another page. */
export function ExploreDock({ settingsOpen, onPanel, onSettings }: {
  settingsOpen: boolean;
  /** Another panel takes the place of the one of the scene. */
  onPanel: () => void;
  onSettings: () => void;
}) {
  const { t } = useAppI18n();
  const { activePanel, openPanel } = usePanelStore();

  const panelIcon = (type: PanelType, Icon: LucideIcon) => (
    <DockIcon Icon={Icon} active={activePanel === type} label={t(`panel.game.${type}`)} onClick={() => { onPanel(); openPanel(type); }} />
  );

  return (
    <TopDock>
      {(home) => <>
        {panelIcon('me', User)}
        {panelIcon('inventory', Backpack)}
        <DockIcon Icon={Home} active center {...home} />
        {panelIcon('map', Map)}
        <DockIcon Icon={Settings} active={settingsOpen} label={t("home.dock.settings")} onClick={onSettings} />
      </>}
    </TopDock>
  );
}
