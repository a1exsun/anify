import {
  sendEmailVerification,
  signInWithPopup,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type AuthProvider,
  type User as FirebaseUser,
} from 'firebase/auth';

import { appleProvider, auth, googleProvider } from '@/firebase';
import { e2eUser } from '@/lib/auth/current-user';
import { isE2EMode } from '@/lib/e2e-mode';

import { AccountError } from './errors';

export interface AccountSession {
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  uid: string;
}

function toAccountSession(user: FirebaseUser | null): AccountSession | null {
  if (!user) {
    return null;
  }

  return {
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
    uid: user.uid,
  };
}

function getE2EAccountSession(): AccountSession {
  return {
    displayName: e2eUser.displayName,
    email: e2eUser.email,
    photoURL: e2eUser.photoURL,
    uid: e2eUser.uid,
  };
}

export function getCurrentAccountSession(): AccountSession | null {
  if (isE2EMode()) {
    return getE2EAccountSession();
  }
  return toAccountSession(auth.currentUser);
}

export function observeAccountSession(listener: (session: AccountSession | null) => void): () => void {
  if (isE2EMode()) {
    queueMicrotask(() => listener(getE2EAccountSession()));
    return () => {};
  }

  const initialSession = getCurrentAccountSession();
  let skipInitialDuplicate = Boolean(initialSession);

  if (initialSession) {
    listener(initialSession);
  }

  return onAuthStateChanged(auth, (user) => {
    const session = toAccountSession(user);

    if (skipInitialDuplicate && session?.uid === initialSession?.uid) {
      skipInitialDuplicate = false;
      return;
    }

    skipInitialDuplicate = false;
    listener(session);
  });
}

export function requireCurrentFirebaseUser(): FirebaseUser {
  const user = auth.currentUser;

  if (!user) {
    throw new AccountError('unauthorized', 'Authentication is required.');
  }

  return user;
}

export async function loginWithPassword(email: string, password: string): Promise<AccountSession> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password.trim());

  if (!credential.user.emailVerified) {
    await signOut(auth).catch(() => undefined);
    throw new AccountError('email-unverified', 'Email verification is required before login.');
  }

  const session = toAccountSession(credential.user);

  if (!session) {
    throw new AccountError('upstream-failed', 'Login did not return a user session.');
  }

  return session;
}

/** Sends the verification email again and signs out. Returns false when the email is verified by now; the player is then signed in. */
export async function resendVerificationEmail(email: string, password: string, continueUrl: string): Promise<boolean> {
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password.trim());

  if (user.emailVerified) {
    return false;
  }

  try {
    await sendEmailVerification(user, { url: continueUrl });
  } finally {
    await signOut(auth).catch(() => undefined);
  }

  return true;
}

async function loginWithProvider(provider: AuthProvider): Promise<AccountSession> {
  const credential = await signInWithPopup(auth, provider);
  const session = toAccountSession(credential.user);

  if (!session) {
    throw new AccountError('upstream-failed', 'Login did not return a user session.');
  }

  return session;
}

export async function loginWithGoogle(): Promise<AccountSession> {
  return loginWithProvider(googleProvider);
}

export async function loginWithApple(): Promise<AccountSession> {
  return loginWithProvider(appleProvider);
}

export async function logoutAccount(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    throw new AccountError('session-clear-failed', 'Failed to clear account session.', { cause: error });
  }
}
