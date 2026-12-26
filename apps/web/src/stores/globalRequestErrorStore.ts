import { create } from "zustand";

export interface GlobalRequestErrorNotice {
  detail?: string;
  endpoint?: string;
  fingerprint: string;
  occurredAt: number;
  retry?: (() => void | Promise<void>) | undefined;
  status?: number;
}

interface GlobalRequestErrorState {
  /** The player closes the shown notice; a covered one with a retry comes back. */
  close: () => void;
  /** A notice with a retry that a newer reason covers. */
  covered: GlobalRequestErrorNotice | null;
  /** The failed request has succeeded after all, so nothing is left to tell. */
  dismiss: () => void;
  notice: GlobalRequestErrorNotice | null;
  report: (payload: Omit<GlobalRequestErrorNotice, "fingerprint" | "occurredAt"> & { coversRetry?: boolean }) => void;
}

const DEDUPE_WINDOW_MS = 4_000;

function buildFingerprint(payload: { endpoint?: string; status?: number; detail?: string }): string {
  return [payload.status ?? "network", payload.endpoint ?? "", payload.detail ?? ""].join("|");
}

export const useGlobalRequestErrorStore = create<GlobalRequestErrorState>()((set, get) => ({
  covered: null,
  notice: null,
  close: () => set(({ covered }) => ({ notice: covered, covered: null })),
  dismiss: () => set({ notice: null, covered: null }),
  report: (payload) => {
    const occurredAt = Date.now();
    const fingerprint = buildFingerprint(payload);
    const current = get().notice;

    if (
      current &&
      current.fingerprint === fingerprint &&
      occurredAt - current.occurredAt < DEDUPE_WINDOW_MS
    ) {
      return;
    }
    // Something else that fails as well, as without a network, must not take away the button to try again.
    if (current?.retry && !payload.retry && !payload.coversRetry) return;
    const covered = payload.retry ? null : current?.retry ? current : get().covered;

    set({
      covered,
      notice: {
        detail: payload.detail,
        // The request that succeeds after all finds its notice by the endpoint, also a covered one.
        endpoint: covered?.endpoint ?? payload.endpoint,
        fingerprint,
        occurredAt,
        retry: payload.retry,
        status: payload.status,
      },
    });
  },
}));
