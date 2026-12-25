import type { User as FirebaseUser } from 'firebase/auth';

import { auth } from '@/firebase';
import { isE2EMode } from '@/lib/e2e-mode';
import { hasMinimumTokenValidity } from '@/lib/auth/token-validity';

export interface AppAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerData: [];
  phoneNumber: string | null;
  getIdToken(forceRefresh?: boolean): Promise<string>;
}

export type AuthTokenOptions = {
  minimumValidityMs?: number;
};

export type CurrentAuthUser = AppAuthUser | FirebaseUser;

export const e2eUser: AppAuthUser = {
  uid: 'e2e-user',
  email: 'e2e@anify.local',
  displayName: 'E2E Player',
  photoURL: null,
  emailVerified: true,
  providerData: [],
  phoneNumber: null,
  async getIdToken() {
    return 'local-e2e-token';
  },
};

export function getCurrentAuthUser(): CurrentAuthUser | null {
  if (isE2EMode()) {
    return e2eUser;
  }
  return auth.currentUser;
}

export function subscribeAuthState(listener: (user: CurrentAuthUser | null) => void): () => void {
  if (isE2EMode()) {
    queueMicrotask(() => listener(e2eUser));
    return () => {};
  }

  return auth.onAuthStateChanged(listener);
}

export async function getAuthToken(options: AuthTokenOptions = {}): Promise<string> {
  const user = getCurrentAuthUser();
  if (user) {
    return getUserAuthToken(user, options.minimumValidityMs);
  }

  if (isE2EMode()) {
    return 'local-e2e-token';
  }

  const loadedUser = auth.currentUser;
  if (loadedUser) {
    return getUserAuthToken(loadedUser, options.minimumValidityMs);
  }

  return new Promise<string>((resolve, reject) => {
    let unsubscribe: (() => void) | null = null;
    const timeout = setTimeout(() => {
      unsubscribe?.();
      reject(new Error('Not authenticated (timeout)'));
    }, 10_000);

    unsubscribe = auth.onAuthStateChanged((nextUser) => {
      if (!nextUser) return;
      clearTimeout(timeout);
      unsubscribe?.();
      void getUserAuthToken(nextUser, options.minimumValidityMs).then(resolve, reject);
    });
  });
}

async function getUserAuthToken(
  user: CurrentAuthUser,
  minimumValidityMs: number | undefined,
): Promise<string> {
  const token = await user.getIdToken();
  if (!minimumValidityMs || hasMinimumTokenValidity(token, minimumValidityMs)) {
    return token;
  }
  return user.getIdToken(true);
}
