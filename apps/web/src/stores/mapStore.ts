import { create } from 'zustand';

type MapZoomLevel = 'realm' | 'town';

interface MapStore {
  zoomLevel: MapZoomLevel;
  selectedRealmId: string | null;
  currentLocationId: string | null;

  closeMap: () => void;
  selectRealm: (realmId: string | null) => void;
  setCurrentLocationId: (locationId: string | null) => void;
  stepBack: () => void;
  reset: () => void;
}

const initialState = {
  zoomLevel: 'realm' as MapZoomLevel,
  selectedRealmId: null,
  currentLocationId: null,
};

export const useMapStore = create<MapStore>((set, get) => ({
  ...initialState,

  closeMap: () =>
    set({
      zoomLevel: 'realm',
      selectedRealmId: null,
    }),

  selectRealm: (realmId) => set({
    selectedRealmId: realmId,
    zoomLevel: realmId === 'anthromyth' ? 'town' : 'realm',
  }),

  setCurrentLocationId: (locationId) => set({ currentLocationId: locationId }),

  stepBack: () => {
    const { zoomLevel } = get();
    if (zoomLevel === 'town') {
      set({
        zoomLevel: 'realm',
        selectedRealmId: null,
      });
    }
  },

  reset: () => set(initialState),
}));
