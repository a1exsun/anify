import { create } from "zustand";

export interface GlobalRequestErrorNotice {
  detail?: string;
  endpoint?: string;
  fingerprint: string;
  id: string;
  occurredAt: number;
  retry?: (() => void | Promise<void>) | undefined;
  status?: number;
}

interface GlobalRequestErrorState {
  dismiss: () => void;
  notice: GlobalRequestErrorNotice | null;
  report: (payload: Omit<GlobalRequestErrorNotice, "fingerprint" | "id" | "occurredAt"> & { fingerprint?: string }) => void;
}

const DEDUPE_WINDOW_MS = 4_000;

function buildFingerprint(payload: { endpoint?: string; status?: number; detail?: string }): string {
  return [payload.status ?? "network", payload.endpoint ?? "", payload.detail ?? ""].join("|");
}

export const useGlobalRequestErrorStore = create<GlobalRequestErrorState>()((set, get) => ({
  notice: null,
  dismiss: () => set({ notice: null }),
  report: (payload) => {
    const occurredAt = Date.now();
    const fingerprint = payload.fingerprint ?? buildFingerprint(payload);
    const current = get().notice;

    if (
      current &&
      current.fingerprint === fingerprint &&
      occurredAt - current.occurredAt < DEDUPE_WINDOW_MS
    ) {
      return;
    }

    set({
      notice: {
        detail: payload.detail,
        endpoint: payload.endpoint,
        fingerprint,
        id: `${occurredAt}-${Math.random().toString(36).slice(2, 8)}`,
        occurredAt,
        retry: payload.retry,
        status: payload.status,
      },
    });
  },
}));
