import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Braces, RefreshCw } from "lucide-react";

import { api } from "@/lib/api";
import {
  parseRemoteSaveEnvelope,
  setRemoteSaveRecord,
} from "@/lib/remote-save-v2";

import styles from "./admin.module.css";

export const Route = createFileRoute("/admin/save")({
  component: AdminSavePage,
});

function AdminSavePage() {
  const [draft, setDraft] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [hasSave, setHasSave] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSave = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const envelope = parseRemoteSaveEnvelope(await api.request("/v1/player/save", {
        method: "GET",
        suppressGlobalError: true,
        signal: AbortSignal.timeout(30_000),
      }));
      const nextDraft = envelope.record ? JSON.stringify(envelope.record, null, 2) : "";
      setRemoteSaveRecord(envelope.record);
      setDraft(nextDraft);
      setHasSave(envelope.record !== null);
    } catch {
      setError("暂时无法读取存档，请重新加载。");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSave();
  }, [loadSave]);

  return (
    <section className={styles.pageSection}>
      <header className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}><Braces size={15} /> Save JSON</div>
          <h1>存档数据</h1>
          <p>只读查看当前用户的存档。测试存档编辑由 Studio 管理员操作。</p>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.secondaryButton} disabled={isLoading} onClick={() => void loadSave()} type="button">
            <RefreshCw className={isLoading ? styles.spinning : undefined} size={17} />
            重新加载
          </button>
          <a className={styles.primaryLink} href={`${import.meta.env.VITE_STUDIO_ORIGIN}/player-saves`}>前往 Studio</a>
        </div>
      </header>

      {error ? <div className={styles.errorBanner} role="alert">{error}</div> : null}

      {isLoading ? (
        <div className={styles.centerState}><span className={styles.loader} />正在读取存档…</div>
      ) : hasSave ? (
        <div className={styles.editorCard}>
          <textarea
            aria-label="存档 JSON"
            className={styles.jsonEditor}
            readOnly
            spellCheck={false}
            value={draft}
          />
        </div>
      ) : error ? null : (
        <div className={styles.emptyState}>
          <DatabaseEmptyIcon />
          <h2>还没有存档</h2>
          <p>完成角色初始化后，这里会显示完整存档 JSON。</p>
          <Link className={styles.primaryLink} to="/landing">前往角色初始化</Link>
        </div>
      )}
    </section>
  );
}

function DatabaseEmptyIcon() {
  return <Braces aria-hidden="true" size={34} />;
}
