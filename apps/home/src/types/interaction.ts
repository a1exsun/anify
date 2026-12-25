export type PanelType = 'shop' | 'storage' | 'tasks' | 'character' | 'inventory' | 'map';

/** Configuration for panel action */
export interface PanelConfig {
  /** Type of panel to open */
  panelType: PanelType;
  /** Optional initial tab or category */
  initialTab?: string;
}
