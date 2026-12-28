import { useNavigate } from '@tanstack/react-router';

import { useChatMode } from '@/contexts/ChatModeContext';
import { draftKey } from '@/lib/contacts';
import { useCharacterStore } from '@/stores/characterStore';

/** Puts the draft of a character on the home page and opens the chat there. Studio must have the last change before. */
export function useTryCharacter() {
  const navigate = useNavigate();
  const { setChatMode } = useChatMode();
  return (draftId: string): Promise<void> => {
    useCharacterStore.getState().setActiveCharacter(draftKey(draftId));
    setChatMode('text');
    return navigate({ to: '/' });
  };
}
