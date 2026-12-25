import type { CodexConversationMessage } from '../../hooks/useCodexConversation.ts';
import { immersiveTurnAction } from '../adventure-illustration.ts';

/** Shell keeps the player's message of every run, so a failed one is hidden once the same text was sent again. */
export function hideRetriedRuns(messages: CodexConversationMessage[]): CodexConversationMessage[] {
  const text = ({ content }: CodexConversationMessage) => immersiveTurnAction(content) ?? content;
  const retried = new Set<string>();
  let unanswered: CodexConversationMessage | undefined;
  for (const message of messages) {
    if (message.role === 'user') {
      if (unanswered?.runId && text(unanswered) === text(message)) retried.add(unanswered.runId);
      unanswered = message;
    } else if (message.role === 'assistant' && message.status !== 'error') {
      unanswered = undefined;
    }
  }
  return messages.filter(({ runId }) => !runId || !retried.has(runId));
}
