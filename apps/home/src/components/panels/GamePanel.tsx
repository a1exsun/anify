import type { ComponentType } from 'react';

import { useAppI18n } from '../../i18n/useAppI18n.ts';
import { usePanelStore } from '../../stores/panelStore.ts';
import type { PanelType } from '../../types/interaction.ts';
import { GameOverlayPanel } from '../GameOverlayPanel.tsx';

import { GAME_DOCK_PANEL_SIZE_CLASS } from './panelSize.ts';

type Panels = Partial<Record<PanelType, ComponentType<{ onClose?: () => void }>>>;

const PANEL_TITLE_KEYS = {
  shop: 'panel.game.shop',
  tasks: 'panel.game.tasks',
  character: 'panel.game.character',
  inventory: 'panel.game.inventory',
  map: 'panel.game.map',
} as const;

/** The content comes from outside, as the original panels have not moved yet. */
export function GamePanel({ panels }: { panels: Panels }) {
  const { t } = useAppI18n();
  const { isOpen, activePanel, closePanel } = usePanelStore();

  if (!isOpen || !activePanel) {
    return null;
  }

  const PanelComponent = panels[activePanel.panelType];
  if (!PanelComponent) {
    return null;
  }

  const title = activePanel.panelType in PANEL_TITLE_KEYS ? t(PANEL_TITLE_KEYS[activePanel.panelType as keyof typeof PANEL_TITLE_KEYS]) : undefined;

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
