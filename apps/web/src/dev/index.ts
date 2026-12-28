import { allowOpening } from '@/adventure-entry/painting';
import { playsWithOwnModel } from '@/create/connection';
import { api } from '@/lib/api';
import { getCurrentAuthUser, subscribeAuthState } from '@/lib/auth/current-user';
import { parseRemoteSaveEnvelope } from '@/lib/remote-save-v2';
import { resetWorldClientState } from '@/lib/resetWorldClientState';
import { clearResetWorldOnboarding } from '@/lib/resetWorldFlow';
import { useSettingsStore } from '@/stores/settingsStore';

import { installAnify, JUMP_PARAMETER, PAGE_FRAME, readStates, signInToTestAccount } from './anify';

/** Only a prologue that this page has started shows its pictures. */
async function showOpening() {
  const { record } = parseRemoteSaveEnvelope(await api.request('/v1/player/save'));
  if (record?.game.adventure) allowOpening(record.uid, record.game.adventure.sessionId);
}

/** The debug tools, or null without the gateway of the local start. Vite alone answers this address with the page itself. */
export async function loadDevTools() {
  const local = await readStates().catch(() => null);
  if (!local) return null;
  const { report } = installAnify(local);

  // There is no model on this machine, so every run has to ask for fixed replies, unless the player's own AI answers.
  const askForFixedReplies = () => {
    const uid = getCurrentAuthUser()?.uid;
    if (uid && !playsWithOwnModel(uid) && !useSettingsStore.getState().debugMode) useSettingsStore.setState({ debugMode: true });
  };
  subscribeAuthState(askForFixedReplies);
  useSettingsStore.subscribe(askForFixedReplies);

  // Every jump arrives with this parameter, from the panel and from a link. What the browser remembers belongs to the data before it.
  const url = new URL(location.href);
  if (url.searchParams.has(JUMP_PARAMETER)) {
    resetWorldClientState();
    clearResetWorldOnboarding();
    // An open chat would cover the home page.
    localStorage.removeItem('anify-home-chat-mode');
    await signInToTestAccount().catch(report);
    if (url.pathname === '/intro') await showOpening();
    url.searchParams.delete(JUMP_PARAMETER);
    history.replaceState(history.state, '', url);
  } else if (url.pathname === '/intro' && window.name === PAGE_FRAME) {
    // On a wide screen the page of the jump starts once more, in the frame beside the panel.
    await signInToTestAccount().then(showOpening).catch(report);
  }
  return import('./DevTools');
}
