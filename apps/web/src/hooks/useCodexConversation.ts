import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  cancelCodexRun,
  createCodexRun,
  getCodexMessages,
  getCodexRun,
  subscribeToCodexRun,
} from "@/lib/codex-shell/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettingsStore } from "@/stores/settingsStore";
import { codexRunError, formatCodexRunFailure, ownModelFailureMessage } from "@/lib/codex-shell/errors";
import { createOwnModel } from "@/lib/codex-shell/ownModel";
import { reportGlobalRequestError } from "@/lib/reportGlobalRequestError";
import { hideRetriedRuns } from "@/lib/codex-shell/retried";
import type {
  CodexHistoryMessage,
  CodexRunRecord,
  CodexRunProgress,
  CodexStreamEvent,
  CodexThread,
  CodexThreadRef,
} from "@/lib/codex-shell/types";

export interface CodexConversationMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  /** On the clock of the server; Infinity for a message that Shell has not begun to answer. */
  timestamp: number;
  runId?: string;
  status: "streaming" | "final" | "error";
}

/** The part of a conversation above the loaded messages. */
export interface EarlierHistory {
  /** Where the next older page ends; null at the first message. */
  cursor: string | null;
  loading: boolean;
  /** Why the last read failed. Only `load` reads again. */
  error: string | null;
  load: () => Promise<void>;
}

const NO_EARLIER = { cursor: null, loading: false, error: null };
const PAGE_SIZE = 50;

interface UseCodexConversationOptions {
  /** Whether the GM speaks, alone or with the characters. */
  gm?: boolean;
  /** IDs of the chat service. */
  characters?: string[];
  thread?: CodexThreadRef;
  historyThreadId?: string | null;
  enabled?: boolean;
  loadHistory?: boolean;
  onToolCompleted?: (tool: string) => void;
  onRunCompleted?: (record: CodexRunRecord, finalText: string) => void | Promise<void>;
}

export interface CodexSendOptions {
  idempotencyKey?: string;
  onAccepted?: () => void;
  onAttached?: (unsentInput: string) => void;
}

interface FollowCodexRunOptions {
  attached: boolean;
  controller: AbortController;
  input?: string;
  runId: string;
  thread?: CodexThread;
}

function historyMessageToConversation(message: CodexHistoryMessage): CodexConversationMessage {
  const parsed = message.createdAt ? Date.parse(message.createdAt) : Number.NaN;
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    timestamp: Number.isFinite(parsed) ? parsed : 0,
    runId: message.runId,
    status: "final",
  };
}

export function useCodexConversation(options: UseCodexConversationOptions) {
  // Mode changes require a world reset and full reload; keep this session's initial preference.
  const [nsfwEnabled] = useState(() => useSettingsStore.getState().game.nsfwEnabled);
  const enabled = options.enabled ?? true;
  const loadHistory = options.loadHistory ?? true;
  const gm = options.gm ?? false;
  const characterKey = (options.characters ?? []).join("+");
  const [messages, setMessages] = useState<CodexConversationMessage[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [earlier, setEarlier] = useState<Omit<EarlierHistory, "load">>(NO_EARLIER);
  const [recoveredKey, setRecoveredKey] = useState<string | null>(null);
  const [creatingRun, setCreatingRun] = useState(false);
  const [commentary, setCommentary] = useState<string[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [progress, setProgress] = useState<CodexRunProgress | null>(null);
  const threadIdRef = useRef<string | null>(options.historyThreadId ?? options.thread?.id ?? null);
  const subscriptionRef = useRef<AbortController | null>(null);
  const runBusyRef = useRef(false);
  const ownModelRef = useRef<ReturnType<typeof createOwnModel> | null>(null);
  const historyRequestRef = useRef<AbortController | null>(null);
  const earlierRequestRef = useRef<AbortController | null>(null);
  const recoveryRequestRef = useRef<AbortController | null>(null);
  const finalTextRef = useRef("");
  const onRunCompletedRef = useRef(options.onRunCompleted);
  onRunCompletedRef.current = options.onRunCompleted;
  const onToolCompletedRef = useRef(options.onToolCompleted);
  onToolCompletedRef.current = options.onToolCompleted;

  const characters = useMemo(() => characterKey ? characterKey.split("+") : [], [characterKey]);
  const configuredThreadId = options.historyThreadId ?? options.thread?.id ?? null;
  // The thread of a character has the same name in every account.
  const uid = useAuth().user?.uid ?? "";
  const conversationKey = `${uid}\0${gm ? "gm" : ""}\0${characterKey}\0${configuredThreadId ?? options.thread?.mode ?? "default"}\0${enabled ? "on" : "off"}`;
  const recovers = enabled && loadHistory && !!configuredThreadId;
  const renderedConversationKeyRef = useRef(conversationKey);
  const currentMessages = renderedConversationKeyRef.current === conversationKey ? messages : [];
  const visibleMessages = useMemo(() => hideRetriedRuns(currentMessages), [currentMessages]);

  /** The loaded messages are replaced as a whole, so an older page still on its way no longer fits above them. */
  const replaceMessages = useCallback((next: CodexConversationMessage[], cursor: string | null = null) => {
    earlierRequestRef.current?.abort();
    earlierRequestRef.current = null;
    setMessages(next);
    setEarlier({ ...NO_EARLIER, cursor });
  }, []);

  const clearMessages = useCallback(() => replaceMessages([]), [replaceMessages]);

  const appendMessage = useCallback((message: Omit<CodexConversationMessage, "id" | "timestamp">) => {
    setMessages((current) => [
      ...current,
      {
        ...message,
        id: crypto.randomUUID(),
        timestamp: Infinity,
      },
    ]);
  }, []);

  const refreshHistory = useCallback(async () => {
    const targetThreadId = configuredThreadId ?? threadIdRef.current;
    if (!enabled || !targetThreadId) return null;
    historyRequestRef.current?.abort();
    const controller = new AbortController();
    historyRequestRef.current = controller;
    setHistoryLoading(true);
    try {
      const history = await getCodexMessages(targetThreadId, { limit: PAGE_SIZE, signal: controller.signal });
      replaceMessages(history.messages.map(historyMessageToConversation), history.nextCursor);
      return history;
    } catch (error) {
      if (!controller.signal.aborted) throw error;
      return null;
    } finally {
      if (historyRequestRef.current === controller) {
        historyRequestRef.current = null;
        setHistoryLoading(false);
      }
    }
  }, [configuredThreadId, enabled, replaceMessages]);

  const { cursor } = earlier;
  const loadEarlier = useCallback(async () => {
    if (!enabled || !configuredThreadId || !cursor || earlierRequestRef.current) return;
    const controller = new AbortController();
    earlierRequestRef.current = controller;
    setEarlier({ cursor, loading: true, error: null });
    try {
      const page = await getCodexMessages(configuredThreadId, { cursor, limit: PAGE_SIZE, signal: controller.signal });
      setMessages((current) => [...page.messages.map(historyMessageToConversation), ...current]);
      setEarlier({ ...NO_EARLIER, cursor: page.nextCursor ?? null });
    } catch (error) {
      if (controller.signal.aborted) return;
      setEarlier({ cursor, loading: false, error: error instanceof Error ? error.message : String(error) });
    } finally {
      if (earlierRequestRef.current === controller) earlierRequestRef.current = null;
    }
  }, [configuredThreadId, cursor, enabled]);

  const followRun = useCallback(async ({
    attached,
    controller,
    input,
    runId,
    thread,
  }: FollowCodexRunOptions): Promise<CodexRunRecord> => {
    const assistantId = `assistant:${runId}`;
    finalTextRef.current = "";
    threadIdRef.current = thread?.id ?? configuredThreadId ?? threadIdRef.current;
    if (subscriptionRef.current === controller) setCreatingRun(false);
    setActiveRunId(runId);
    setCommentary([]);
    setProgress({ phase: "queued", state: "in_progress" });

    setMessages((current) => {
      const withoutRun = current.filter((message) => (
        message.runId !== runId || (attached && message.role === "user")
      ));
      const next = [...withoutRun];
      if (!attached && input) {
        next.push({
          id: `user:${runId}`,
          role: "user",
          content: input,
          timestamp: Infinity,
          runId,
          status: "final",
        });
      }
      next.push({
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: Infinity,
        runId,
        status: "streaming",
      });
      return next;
    });

    let streamingMessageId: string | undefined;
    const updateMessage = (content: string, status: CodexConversationMessage["status"]) => {
      setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, content, status } : message));
    };
    const ownModel = ownModelRef.current = createOwnModel({
      runId, uid,
      onText: (delta, attempt) => updateAssistant({ type: "message.delta", messageId: attempt, delta }),
    });
    const leave = () => ownModel.stop();
    controller.signal.addEventListener("abort", leave);
    const updateAssistant = (event: CodexStreamEvent) => {
      if (event.type === "model.asked" && event.callId) {
        ownModel.ask(event.callId).catch((error) => console.error("[useCodexConversation] The model of the player was not asked", error));
      }
      if (event.type === "message.commentary" && typeof event.text === "string") {
        setCommentary((messages) => [...messages, event.text!]);
      }
      if (event.type === "run.started") {
        setProgress({ phase: "preparing", state: "in_progress" });
        const startedAt = Date.parse(event.startedAt ?? "");
        // A run found again already has the time of its message from the history.
        if (startedAt) setMessages((current) => current.map((message) => (
          message.runId === runId && message.timestamp === Infinity ? { ...message, timestamp: startedAt } : message
        )));
      }
      if (event.type === "run.progress" && event.progress) {
        setProgress(event.progress);
        // Progress keeps only the last state, so a render can miss a tool that ended just before the next one began.
        if (event.progress.state === "completed" && event.progress.tool) onToolCompletedRef.current?.(event.progress.tool);
      }
      if (event.type === "message.delta") {
        setProgress({ phase: "responding", state: "in_progress" });
        if (event.messageId !== streamingMessageId) {
          streamingMessageId = event.messageId;
          finalTextRef.current = "";
        }
        finalTextRef.current += event.delta ?? "";
      }
      if (event.type === "message.completed") {
        setProgress({ phase: "finishing", state: "in_progress" });
        finalTextRef.current = event.text ?? "";
      }
      if (event.type === "message.delta" || event.type === "message.completed") {
        updateMessage(finalTextRef.current, "streaming");
      } else if (event.type === "run.completed" || event.type === "run.failed" || event.type === "run.cancelled") {
        // Keep inputs locked until the completion handler has synchronized the save.
        setProgress({ phase: "finishing", state: "in_progress" });
      }
    };

    try {
      const showFailure = (text: string, reason: string) => {
        updateMessage(formatCodexRunFailure(text, reason, useSettingsStore.getState().display.language), "error");
      };
      const record = await subscribeToCodexRun(runId, updateAssistant, controller.signal).catch((error: Error) => {
        // Shell no longer has the run, so its message must not wait any longer.
        if (!controller.signal.aborted) showFailure(finalTextRef.current, error.message);
        throw error;
      });
      // Shell does not know what the service of the player said.
      const reason = record.status === "failed" && ownModel.failure();
      if (reason) record.error = ownModelFailureMessage(reason, useSettingsStore.getState().display.language);
      // Shell keeps the words of a stopped run without a marker that was cut off.
      const finalText = record.finalResponse || (record.status === "cancelled" ? "" : finalTextRef.current);
      threadIdRef.current = record.thread?.id ?? thread?.id ?? configuredThreadId ?? threadIdRef.current;
      if (record.status === "completed" || (record.status === "cancelled" && finalText)) updateMessage(finalText, "final");
      else showFailure(finalText, codexRunError(record));
      await onRunCompletedRef.current?.(record, finalText);
      return record;
    } finally {
      controller.signal.removeEventListener("abort", leave);
      leave();
      if (subscriptionRef.current === controller) {
        subscriptionRef.current = null;
        setProgress(null);
        runBusyRef.current = false;
        setCreatingRun(false);
      }
      setActiveRunId((current) => current === runId ? null : current);
    }
  }, [configuredThreadId, uid]);

  useEffect(() => {
    subscriptionRef.current?.abort();
    subscriptionRef.current = null;
    historyRequestRef.current?.abort();
    historyRequestRef.current = null;
    recoveryRequestRef.current?.abort();
    const recoveryController = new AbortController();
    recoveryRequestRef.current = recoveryController;
    renderedConversationKeyRef.current = conversationKey;
    runBusyRef.current = false;
    setCreatingRun(false);
    setActiveRunId(null);
    setProgress(null);
    setHistoryLoading(false);
    setRecoveredKey(null);
    threadIdRef.current = configuredThreadId;
    replaceMessages([]);
    if (recovers) {
      void (async () => {
        const history = await refreshHistory();
        if (
          recoveryController.signal.aborted
          || recoveryRequestRef.current !== recoveryController
          || renderedConversationKeyRef.current !== conversationKey
          || !history
        ) return;

        const latest = history.messages.at(-1);
        if (latest?.role !== "user" || !latest.runId) return;
        const run = await getCodexRun(latest.runId, recoveryController.signal);
        if (runBusyRef.current) return;
        if (run.status === "completed") {
          await refreshHistory();
          return;
        }
        if (run.status === "failed" || run.status === "cancelled") {
          // Shell stores no reply for such a run, so its record tells how the turn ended.
          appendMessage({
            role: "assistant",
            content: formatCodexRunFailure("", codexRunError(run), useSettingsStore.getState().display.language),
            runId: run.runId,
            status: "error",
          });
          return;
        }

        runBusyRef.current = true;
        subscriptionRef.current = recoveryController;
        await followRun({
          attached: true,
          controller: recoveryController,
          runId: run.runId,
          thread: run.thread ?? { id: configuredThreadId },
        });
      })().catch((error) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          console.error("[useCodexConversation] Failed to recover active run:", error);
          reportGlobalRequestError(error, { endpoint: "/api/codex/v1/runs" });
        }
      }).finally(() => {
        if (recoveryRequestRef.current === recoveryController) setRecoveredKey(conversationKey);
      });
    }
    return () => {
      recoveryController.abort();
    };
  }, [appendMessage, configuredThreadId, conversationKey, followRun, gm, characterKey, recovers, refreshHistory, replaceMessages]);

  useEffect(() => () => {
    subscriptionRef.current?.abort();
    historyRequestRef.current?.abort();
    earlierRequestRef.current?.abort();
    recoveryRequestRef.current?.abort();
  }, []);

  /** Stop following the active run locally after the player cancelled it. */
  const abortActiveRun = useCallback(() => {
    subscriptionRef.current?.abort();
    subscriptionRef.current = null;
    runBusyRef.current = false;
    setCreatingRun(false);
    setActiveRunId(null);
    setProgress(null);
  }, []);

  // The run ends for every page that follows it, and its events tell this one.
  const stop = useMemo(() => activeRunId
    ? () => {
      ownModelRef.current?.stop();
      void cancelCodexRun(activeRunId).catch((error) => reportGlobalRequestError(error, { endpoint: "/api/codex/v1/runs" }));
    }
    : undefined, [activeRunId]);

  const sendMessage = useCallback(async (input: string, sendOptions?: CodexSendOptions) => {
    const text = input.trim();
    if (!enabled || !text || (!gm && characters.length === 0) || runBusyRef.current) return null;

    runBusyRef.current = true;
    setCreatingRun(true);
    setProgress({ phase: "preparing", state: "in_progress" });
    historyRequestRef.current?.abort();
    historyRequestRef.current = null;
    setHistoryLoading(false);
    subscriptionRef.current?.abort();
    const controller = new AbortController();
    subscriptionRef.current = controller;

    let created: Awaited<ReturnType<typeof createCodexRun>>;
    try {
      created = await createCodexRun({
        input: text,
        nsfwEnabled,
        gm,
        characters,
        thread: options.thread,
      }, controller.signal, sendOptions?.idempotencyKey);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        console.error("[useCodexConversation] createCodexRun failed", error);
      }
      if (subscriptionRef.current === controller) {
        subscriptionRef.current = null;
        setProgress(null);
        runBusyRef.current = false;
        setCreatingRun(false);
      }
      // An answer that arrives after the player moved on says nothing about the conversation shown now.
      if (controller.signal.aborted) throw new DOMException("Conversation context changed.", "AbortError");
      throw error;
    }
    const runId = created.runId;
    if (created.attached) {
      sendOptions?.onAttached?.(text);
    } else {
      sendOptions?.onAccepted?.();
    }
    return followRun({
      attached: created.attached === true,
      controller,
      input: text,
      runId,
      thread: created.thread,
    });
  }, [conversationKey, enabled, followRun, nsfwEnabled, options.thread, gm, characters]);

  const shownEarlier = renderedConversationKeyRef.current === conversationKey ? earlier : NO_EARLIER;
  const earlierHistory = useMemo<EarlierHistory>(() => ({ ...shownEarlier, load: loadEarlier }), [shownEarlier, loadEarlier]);

  return {
    messages: visibleMessages,
    earlier: earlierHistory,
    abortActiveRun,
    /** Ends the run of this conversation; undefined while there is none. */
    stop,
    commentaryMessages: activeRunId && renderedConversationKeyRef.current === conversationKey ? commentary : [],
    appendMessage,
    clearMessages,
    sendMessage,
    historyLoading,
    /** Whether a run started earlier is still being looked for or followed; true from the first render. */
    recovering: recovers && recoveredKey !== conversationKey,
    streaming: creatingRun || activeRunId !== null,
    progress: renderedConversationKeyRef.current === conversationKey ? progress : null,
    activeRunId,
  };
}
