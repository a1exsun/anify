import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  verifyPasswordResetCode,
} from 'firebase/auth';

import { auth } from '@/firebase';

import { normalizeAccountOperationError } from './errors';

const AUTH_ERROR_MAPPINGS: Record<string, string> = {
  'auth/email-already-in-use': 'email-in-use',
  'auth/expired-action-code': 'expired-oob-code',
  'auth/invalid-action-code': 'invalid-oob-code',
  'auth/invalid-email': 'invalid-email',
  'auth/too-many-requests': 'rate-limited',
  'auth/user-not-found': 'user-not-found',
  'auth/weak-password': 'weak-password',
};

export async function registerWithPassword(email: string, password: string, continueUrl: string): Promise<void> {
  try {
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password.trim());
    try {
      await sendEmailVerification(credential.user, { url: continueUrl });
    } finally {
      await signOut(auth);
    }
  } catch (error) {
    throw normalizeAccountOperationError(error, AUTH_ERROR_MAPPINGS, 'upstream-failed');
  }
}

export async function requestPasswordReset(email: string, continueUrl: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim(), {
      url: continueUrl,
    });
  } catch (error) {
    throw normalizeAccountOperationError(error, AUTH_ERROR_MAPPINGS, 'upstream-failed');
  }
}

export async function verifyPasswordResetToken(oobCode: string): Promise<string> {
  try {
    return await verifyPasswordResetCode(auth, oobCode);
  } catch (error) {
    throw normalizeAccountOperationError(error, AUTH_ERROR_MAPPINGS, 'upstream-failed');
  }
}

export async function applyPasswordResetCode(oobCode: string, newPassword: string): Promise<void> {
  try {
    await confirmPasswordReset(auth, oobCode, newPassword);
  } catch (error) {
    throw normalizeAccountOperationError(error, AUTH_ERROR_MAPPINGS, 'upstream-failed');
  }
}
