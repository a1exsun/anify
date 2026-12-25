import { api } from '@/lib/api';
import { e2eUser } from '@/lib/auth/current-user';
import { isE2EMode } from '@/lib/e2e-mode';
import { parseRemoteSaveEnvelope, type RemoteSaveEnvelopeV2 } from '@/lib/remote-save-v2';
import { auth } from '@/firebase';

export interface PlayerStateSnapshot {
  characterName: string;
  isInitialized: boolean;
}

export async function loadPlayerStateSnapshot(): Promise<PlayerStateSnapshot | null> {
  if (isE2EMode()) {
    return {
      characterName: e2eUser.displayName ?? 'E2E Player',
      isInitialized: true,
    };
  }

  const user = auth.currentUser;
  if (!user) {
    return null;
  }

  const envelope = parseRemoteSaveEnvelope(
    await api.request('/v1/player/save', { method: 'GET', suppressGlobalError: true }) as RemoteSaveEnvelopeV2,
  );
  if (!envelope.record) {
    return null;
  }
  if (envelope.record.uid !== user.uid) {
    throw new Error('Engine save owner does not match the authenticated Firebase user.');
  }

  return {
    characterName: envelope.record.profile.name,
    isInitialized: envelope.record.profile.isInitialized,
  };
}
