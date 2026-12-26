import { create } from 'zustand';

import type { BootstrapErrorCategory, BootstrapRuntimeState } from '@/types/engine';

type AccountBootstrapStatus = 'idle' | 'loading' | 'ready' | 'degraded';

interface AccountBootstrapState {
  errorCategory: BootstrapErrorCategory | null;
  profileInitialized: boolean | null;
  retryToken: number;
  status: AccountBootstrapStatus;
}

interface AccountBootstrapActions {
  applyRuntimeState: (state: BootstrapRuntimeState) => void;
  markIdle: () => void;
  requestRetry: () => void;
}

type AccountBootstrapStore = AccountBootstrapState & AccountBootstrapActions;

const initialState: AccountBootstrapState = {
  errorCategory: null,
  profileInitialized: null,
  retryToken: 0,
  status: 'idle',
};

export const useAccountBootstrapStore = create<AccountBootstrapStore>()((set) => ({
  ...initialState,
  applyRuntimeState: (state) => set({ errorCategory: null, profileInitialized: null, ...state }),
  markIdle: () => set((state) => ({
    ...initialState,
    retryToken: state.retryToken,
  })),
  requestRetry: () => set((state) => ({
    retryToken: state.retryToken + 1,
  })),
}));
