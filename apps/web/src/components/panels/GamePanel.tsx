import { usePanelStore } from '@/stores/panelStore';
import type { PanelType } from '@/types';
import { useAppI18n } from '@/i18n/useAppI18n';

import { GameOverlayPanel } from '../GameOverlayPanel';

import { CharacterPanel } from './CharacterPanel';
import { InventoryPanel } from './InventoryPanel';
import { ShopPanel } from './ShopPanel';

import { TasksPanel } from './TasksPanel';
import { GAME_DOCK_PANEL_SIZE_CLASS } from './panelSize';

const PANEL_COMPONENTS: Partial<Record<PanelType, React.ComponentType<{ onClose?: () => void }>>> = {
  shop: ShopPanel,
  tasks: TasksPanel,
  character: CharacterPanel,
  inventory: InventoryPanel,
};

const PANEL_TITLE_KEYS: Partial<Record<PanelType, string>> = {
  shop: 'panel.game.shop',
  tasks: 'panel.game.tasks',
  character: 'panel.game.character',
  inventory: 'panel.game.inventory',
};

export function GamePanel() {
  const { t } = useAppI18n();
  const { isOpen, activePanel, closePanel } = usePanelStore();

  if (!isOpen || !activePanel) {
    return null;
  }

  const PanelComponent = PANEL_COMPONENTS[activePanel.panelType];
  if (!PanelComponent) {
    return null;
  }

  const titleKey = PANEL_TITLE_KEYS[activePanel.panelType];
  const title = titleKey ? t(titleKey) : undefined;

  return (
    <GameOverlayPanel
      closeOnBackdropClick
      onClose={closePanel}
      position="center"
      title={title}
      widthClass={GAME_DOCK_PANEL_SIZE_CLASS}
    >
      <PanelComponent onClose={closePanel} />
    </GameOverlayPanel>
  );
}
