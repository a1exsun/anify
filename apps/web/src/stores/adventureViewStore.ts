import { create } from "zustand";

interface AdventureViewState {
  immersiveModeEnabled: boolean;
  setImmersiveModeEnabled: (enabled: boolean) => void;
}

// View state is temporary and never changes the user's saved display preferences.
export const useAdventureViewStore = create<AdventureViewState>()((set) => ({
  immersiveModeEnabled: false,
  setImmersiveModeEnabled: (immersiveModeEnabled) => set({ immersiveModeEnabled }),
}));
