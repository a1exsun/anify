import { create } from 'zustand';

import type { BootstrapErrorCategory, BootstrapRuntimeState } from '@/types/engine';

type AccountBootstrapStatus = 'idle' | 'loading' | 'ready' | 'degraded' | 'error';

interface AccountBootstrapState {
  characterName: string | null;
  error: Error | null;
  errorCategory: BootstrapErrorCategory | null;
  lastUpdatedAt: number | null;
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
  characterName: null,
  error: null,
  errorCategory: null,
  lastUpdatedAt: null,
  profileInitialized: null,
  retryToken: 0,
  status: 'idle',
};

export const useAccountBootstrapStore = create<AccountBootstrapStore>()((set) => ({
  ...initialState,
  applyRuntimeState: (state) => set(() => {
    const timestamp = Date.now();

    switch (state.status) {
      case 'loading':
        return {
          ...initialState,
          lastUpdatedAt: timestamp,
          retryToken: useAccountBootstrapStore.getState().retryToken,
          status: 'loading',
        };
      case 'unauthenticated':
        return {
          ...initialState,
          lastUpdatedAt: timestamp,
          retryToken: useAccountBootstrapStore.getState().retryToken,
        };
      case 'ready':
        return {
          characterName: state.characterName ?? null,
          error: null,
          errorCategory: null,
          lastUpdatedAt: timestamp,
          profileInitialized: state.profileInitialized,
          retryToken: useAccountBootstrapStore.getState().retryToken,
          status: 'ready',
        };
      case 'degraded':
      case 'error':
        return {
          characterName: null,
          error: state.error,
          errorCategory: state.errorCategory,
          lastUpdatedAt: timestamp,
          profileInitialized: null,
          retryToken: useAccountBootstrapStore.getState().retryToken,
          status: state.status,
        };
      default:
        return initialState;
    }
  }),
  markIdle: () => set((state) => ({
    ...initialState,
    retryToken: state.retryToken,
  })),
  requestRetry: () => set((state) => ({
    retryToken: state.retryToken + 1,
  })),
}));
