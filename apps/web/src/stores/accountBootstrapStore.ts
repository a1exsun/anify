import { create } from 'zustand';

import type { BootstrapErrorCategory, BootstrapRuntimeState } from '@/types/engine';

type AccountBootstrapStatus = 'idle' | 'loading' | 'ready' | 'degraded' | 'error';

interface AccountBootstrapState {
  error: Error | null;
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
  error: null,
  errorCategory: null,
  profileInitialized: null,
  retryToken: 0,
  status: 'idle',
};

export const useAccountBootstrapStore = create<AccountBootstrapStore>()((set) => ({
  ...initialState,
  applyRuntimeState: (state) => set(() => {
    switch (state.status) {
      case 'loading':
        return {
          ...initialState,
          retryToken: useAccountBootstrapStore.getState().retryToken,
          status: 'loading',
        };
      case 'unauthenticated':
        return {
          ...initialState,
          retryToken: useAccountBootstrapStore.getState().retryToken,
        };
      case 'ready':
        return {
          error: null,
          errorCategory: null,
          profileInitialized: state.profileInitialized,
          retryToken: useAccountBootstrapStore.getState().retryToken,
          status: 'ready',
        };
      case 'degraded':
      case 'error':
        return {
          error: state.error,
          errorCategory: state.errorCategory,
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
