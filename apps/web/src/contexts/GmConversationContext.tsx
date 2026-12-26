import { useRouterState } from '@tanstack/react-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useAdventureRouting } from '@/adventure-entry/useAdventureRouting';
import { useAuth } from '@/contexts/AuthContext';
import { useWorld } from '@/contexts/WorldContext';
import { useCodexConversation } from '@/hooks/useCodexConversation';
import { mutateSave, useSave } from '@/hooks/useSave';
import type { CodexRunRecord } from '@/lib/codex-shell/types';
import type { AdventureSession } from '@/types/engine';
import { refreshAdventureMedia } from '@/lib/adventure-media-state';
import { getRemoteSaveRecord, type RemoteSaveRecordV2 } from '@/lib/remote-save-v2';
import { formatItemUseInput } from '@/lib/item-use-input';
import { useAppI18n } from '@/i18n/useAppI18n';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';

const MEDIA_TOOLS = ['anify_generate_adventure_image', 'anify_generate_adventure_video'];

interface GmCompletion {
  run: CodexRunRecord;
  previousRecord: RemoteSaveRecordV2 | null;
  record: RemoteSaveRecordV2 | null;
  error?: unknown;
}

type GmContext = ReturnType<typeof useCodexConversation> & {
  ready: boolean;
  completion: GmCompletion | null;
  /** The adventure that ended while its page was open. Its story stays there until the player leaves. */
  ended: AdventureSession | null;
  closeEnded: () => void;
  itemInputVersion: number;
  useItem: (itemId: string, name: string, onAccepted?: () => void) => ReturnType<ReturnType<typeof useCodexConversation>['sendMessage']>;
};

const Context = createContext<GmContext | null>(null);

export function GmConversationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { save } = useSave();
  const owner = save ? `${user?.uid ?? ''}:${save.worldId}:${save.companion?.id ?? ''}` : null;
  const [session, setSession] = useState({ owner, id: 0 });
  // Another save, or none, starts a new session. The first save only fills the open one, so the pages stay as they are.
  if (session.owner !== owner) setSession({ owner, id: session.owner === null ? session.id : session.id + 1 });
  return <GmSession key={session.id}>{children}</GmSession>;
}

function GmSession({ children }: { children: ReactNode }) {
  useAdventureRouting();
  const { save, isLoading, error } = useSave();
  const { currentWorld } = useWorld();
  const { language, t } = useAppI18n();
  const [completion, setCompletion] = useState<GmCompletion | null>(null);
  const [itemInputVersion, setItemInputVersion] = useState(0);
  // The page of the old route stays mounted until the new one is resolved.
  const onAdventurePage = useRouterState({ select: (state) => state.resolvedLocation?.pathname === '/adventure' });
  const [shown, setShown] = useState<AdventureSession | null>(null);
  const open = onAdventurePage ? save?.adventure ?? shown : null;
  if (open !== shown) setShown(open);
  const closeEnded = useCallback(() => setShown(null), []);
  const adventure = save?.adventure ?? open;
  const ended = save?.adventure ? null : open;
  const threadId = adventure?.gmThreadId ?? save?.pendingGmThreadId;
  // A companion adventure only accepts the thread Engine reserved, so it never opens a new or shared one.
  const ready = !!save && !isLoading && !error && currentWorld?.world.id === save.worldId
    && (!save.companion || !!threadId);
  const plugins = useMemo(() => {
    // A private companion has no plugin; the GM voices it, so no public NPC may join instead.
    const party = save?.companion ? []
      : adventure?.partyCharacterIds ?? currentWorld?.world.initialPartyCharacterIds ?? [];
    const ids = party.flatMap(id => {
      const plugin = currentWorld?.characters.find(character => character.id === id)?.codexPluginId;
      return plugin ? [plugin] : [];
    });
    return ['anify-gm', ...new Set(ids.sort())];
  }, [currentWorld, adventure?.partyCharacterIds, save?.companion]);
  const thread = useMemo(() => threadId ? { id: threadId } : { mode: 'new' as const }, [threadId]);
  const onRunCompleted = useCallback(async (run: CodexRunRecord) => {
    const previousRecord = getRemoteSaveRecord();
    try {
      await mutateSave(undefined, true);
      setCompletion({ run, previousRecord, record: getRemoteSaveRecord() });
    } catch (error) {
      reportGlobalRequestError(error, { endpoint: '/api/v1/player/save' });
      setCompletion({ run, previousRecord, record: null, error });
    }
  }, []);
  const conversation = useCodexConversation({
    plugins, thread, historyThreadId: threadId,
    enabled: ready, onRunCompleted,
    onToolCompleted: (tool) => { if (MEDIA_TOOLS.includes(tool)) void refreshAdventureMedia(); },
  });
  const useItem = useCallback(async (itemId: string, name: string, onAccepted?: () => void) => {
    if (!ready || save.battleState || (save.adventure && save.adventure.phase !== 'active')) {
      return null;
    }
    let accepted = false;
    const run = await conversation.sendMessage(formatItemUseInput(itemId, name, language), {
      onAccepted: () => {
        accepted = true;
        setItemInputVersion(version => version + 1);
        onAccepted?.();
      },
      onAttached: () => reportGlobalRequestError(new Error(t('chatSystem.activeRunAttached')), { endpoint: '/api/codex/v1/runs', status: 409 }),
    });
    return accepted ? run : null;
  }, [conversation.sendMessage, language, ready, save, t]);
  return <Context.Provider value={{ ...conversation, ready, completion, ended, closeEnded, itemInputVersion, useItem }}>{children}</Context.Provider>;
}

export function useGmConversation() {
  const context = useContext(Context);
  if (!context) throw new Error('useGmConversation must be used within GmConversationProvider');
  return context;
}
