import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, MessageCircle, MessagesSquare, RefreshCw, UserRound } from "lucide-react";

import { InlineMarkdownText } from "@/components/ui/InlineMarkdownText";
import { getCodexMessages, getCodexThreads } from "@/lib/codex-shell/client";
import type {
  CodexHistoryMessage,
  CodexThreadListItem,
} from "@/lib/codex-shell/types";

import styles from "./admin.module.css";

export const Route = createFileRoute("/admin/threads")({
  component: AdminThreadsPage,
});

function AdminThreadsPage() {
  const [threads, setThreads] = useState<CodexThreadListItem[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CodexHistoryMessage[]>([]);
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const selectedThread = useMemo(
    () => threads.find((thread) => thread.id === selectedThreadId) ?? null,
    [selectedThreadId, threads],
  );

  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingThreads(true);
    setThreadError(null);
    void getCodexThreads(controller.signal)
      .then(({ threads: nextThreads }) => {
        setThreads(nextThreads);
        setSelectedThreadId((current) => (
          current && nextThreads.some((thread) => thread.id === current)
            ? current
            : nextThreads[0]?.id ?? null
        ));
      })
      .catch((loadError) => {
        if (!controller.signal.aborted) {
          setThreadError(loadError instanceof Error ? loadError.message : "读取会话列表失败。");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingThreads(false);
      });
    return () => controller.abort();
  }, [refreshToken]);

  useEffect(() => {
    if (!selectedThreadId) {
      setMessages([]);
      setHistoryError(null);
      return;
    }

    const controller = new AbortController();
    setIsLoadingHistory(true);
    setHistoryError(null);
    setMessages([]);

    void loadCompleteHistory(selectedThreadId, controller.signal)
      .then(setMessages)
      .catch((loadError) => {
        if (!controller.signal.aborted) {
          setHistoryError(loadError instanceof Error ? loadError.message : "读取对话历史失败。");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingHistory(false);
      });

    return () => controller.abort();
  }, [refreshToken, selectedThreadId]);

  return (
    <section className={`${styles.pageSection} ${styles.threadsPage}`}>
      <header className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}><MessagesSquare size={15} /> Codex Shell</div>
          <h1>会话历史</h1>
          <p>只读查看当前用户的全部 codex-shell threads 与历史消息。</p>
        </div>
        <button className={styles.secondaryButton} disabled={isLoadingThreads || isLoadingHistory} onClick={() => setRefreshToken((value) => value + 1)} type="button">
          <RefreshCw className={isLoadingThreads || isLoadingHistory ? styles.spinning : undefined} size={17} />
          刷新
        </button>
      </header>

      {threadError ? <div className={styles.errorBanner} role="alert">{threadError}</div> : null}

      <div className={styles.threadBrowser}>
        <aside className={styles.threadSidebar}>
          <div className={styles.threadSidebarHeader}>
            <span>Threads</span>
            <span className={styles.countBadge}>{threads.length}</span>
          </div>
          <div className={styles.threadList}>
            {isLoadingThreads && threads.length === 0 ? (
              <div className={styles.sidebarState}><span className={styles.loader} />读取中…</div>
            ) : threads.length === 0 ? (
              <div className={styles.sidebarState}>暂无会话</div>
            ) : threads.map((thread) => (
              <button
                className={`${styles.threadItem} ${thread.id === selectedThreadId ? styles.threadItemActive : ""}`}
                key={thread.id}
                onClick={() => setSelectedThreadId(thread.id)}
                type="button"
              >
                <span className={styles.threadIcon}>
                  {thread.kind === "character" ? <MessageCircle size={17} /> : <Bot size={17} />}
                </span>
                <span className={styles.threadItemText}>
                  <strong>{threadLabel(thread)}</strong>
                  <small>{thread.id}</small>
                </span>
                {thread.activeRunStatus ? <span className={styles.liveDot} title="当前有运行中的请求" /> : null}
              </button>
            ))}
          </div>
        </aside>

        <div className={styles.conversationPanel}>
          {selectedThread ? (
            <>
              <div className={styles.conversationHeader}>
                <div>
                  <strong>{threadLabel(selectedThread)}</strong>
                  <span>{selectedThread.id}</span>
                </div>
                <span className={styles.readOnlyBadge}>只读</span>
              </div>
              <div className={styles.messageList}>
                {isLoadingHistory ? (
                  <div className={styles.centerState}><span className={styles.loader} />正在加载完整历史…</div>
                ) : historyError ? (
                  <div className={styles.errorBanner} role="alert">{historyError}</div>
                ) : messages.length === 0 ? (
                  <div className={styles.emptyConversation}>
                    <MessagesSquare size={30} />
                    <span>这个 thread 还没有历史消息。</span>
                  </div>
                ) : messages.map((message) => <HistoryMessage key={message.id} message={message} />)}
              </div>
            </>
          ) : (
            <div className={styles.emptyConversation}>
              <MessagesSquare size={34} />
              <span>从左侧选择一个 thread 查看对话。</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

async function loadCompleteHistory(
  threadId: string,
  signal: AbortSignal,
): Promise<CodexHistoryMessage[]> {
  let cursor: string | undefined;
  let messages: CodexHistoryMessage[] = [];
  do {
    const page = await getCodexMessages(threadId, { cursor, limit: 100, signal });
    messages = [...page.messages, ...messages];
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return messages;
}

function threadLabel(thread: CodexThreadListItem): string {
  if (thread.kind === "character") {
    return thread.id.replace(/^character:/u, "") || "角色会话";
  }
  return "GM 会话";
}

function HistoryMessage({ message }: { message: CodexHistoryMessage }) {
  const isUser = message.role === "user";
  return (
    <article className={`${styles.messageRow} ${isUser ? styles.messageRowUser : ""}`}>
      <div className={`${styles.messageAvatar} ${isUser ? styles.messageAvatarUser : ""}`}>
        {isUser ? <UserRound size={17} /> : <Bot size={17} />}
      </div>
      <div className={styles.messageBody}>
        <div className={styles.messageMeta}>
          <strong>{isUser ? "用户" : "Codex"}</strong>
          {message.createdAt ? <time dateTime={message.createdAt}>{formatMessageTime(message.createdAt)}</time> : null}
        </div>
        <div className={styles.messageContent}><InlineMarkdownText text={message.content} /></div>
      </div>
    </article>
  );
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
