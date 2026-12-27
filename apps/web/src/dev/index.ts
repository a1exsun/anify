import { resetWorldClientState } from '@/lib/resetWorldClientState';
import { useSettingsStore } from '@/stores/settingsStore';

import { installAnify, JUMP_PARAMETER, readStates, signInToTestAccount } from './anify';

/** The debug tools, or null without the gateway of the local start. Vite alone answers this address with the page itself. */
export async function loadDevTools() {
  const local = await readStates().catch(() => null);
  if (!local) return null;
  const { report } = installAnify(local);

  // There is no model on this machine, so every run has to ask for fixed replies, also after signing out.
  const askForFixedReplies = () => {
    if (!useSettingsStore.getState().debugMode) useSettingsStore.setState({ debugMode: true });
  };
  askForFixedReplies();
  useSettingsStore.subscribe(askForFixedReplies);

  // Every jump arrives with this parameter, from the panel and from a link. What the browser remembers belongs to the data before it.
  const url = new URL(location.href);
  if (url.searchParams.has(JUMP_PARAMETER)) {
    resetWorldClientState();
    await signInToTestAccount().catch(report);
    url.searchParams.delete(JUMP_PARAMETER);
    history.replaceState(history.state, '', url);
  }
  return import('./DevTools');
}
