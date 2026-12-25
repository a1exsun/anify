/** Available panel types in the game */
export type PanelType = 'shop' | 'storage' | 'tasks' | 'character' | 'inventory' | 'map';

/** Configuration of the open panel */
export interface PanelConfig {
  /** Type of panel to open */
  panelType: PanelType;
  /** Optional initial tab or category */
  initialTab?: string;
}
