import { updateProfile } from 'firebase/auth';

import { uploadPlayerAvatar } from '@/lib/player-avatar';

import { normalizeAccountOperationError } from './errors';
import { requireCurrentFirebaseUser } from './session';

export interface AccountProfile {
  displayName: string;
  email: string | null;
  photoURL: string | null;
  uid: string;
}

const PROFILE_ERROR_MAPPINGS: Record<string, string> = {
  'auth/requires-recent-login': 'unauthorized',
};

function toAccountProfile(user: ReturnType<typeof requireCurrentFirebaseUser>): AccountProfile {
  return {
    displayName: user.displayName ?? '',
    email: user.email,
    photoURL: user.photoURL,
    uid: user.uid,
  };
}

export async function saveAccountProfile(input: {
  customAvatarBlob?: Blob | null;
  displayName?: string;
}): Promise<AccountProfile> {
  const user = requireCurrentFirebaseUser();
  const displayName = input.displayName?.trim() ?? '';

  if (!displayName) {
    throw Object.assign(new Error('Name is required'), { code: 'name-required' });
  }

  try {
    const photoURL = input.customAvatarBlob
      ? await uploadPlayerAvatar(input.customAvatarBlob)
      : user.photoURL;
    await updateProfile(user, { displayName, photoURL });
    await user.reload();
    return toAccountProfile(user);
  } catch (error) {
    throw normalizeAccountOperationError(error, PROFILE_ERROR_MAPPINGS, 'upstream-failed');
  }
}
