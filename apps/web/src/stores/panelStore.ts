import { create } from 'zustand';

import type { PanelType } from '@/types';

interface PanelStore {
  activePanel: PanelType | null;
  openPanel: (panel: PanelType) => void;
  closePanel: () => void;
}

export const usePanelStore = create<PanelStore>((set) => ({
  activePanel: null,
  openPanel: (activePanel) => set({ activePanel }),
  closePanel: () => set({ activePanel: null }),
}));
