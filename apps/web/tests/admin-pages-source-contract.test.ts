import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("admin routes stay read-only for codex history and use complete history pagination", () => {
  const layout = readFileSync(new URL("../src/routes/admin.tsx", import.meta.url), "utf8");
  const savePage = readFileSync(new URL("../src/routes/admin/save.tsx", import.meta.url), "utf8");
  const threadsPage = readFileSync(new URL("../src/routes/admin/threads.tsx", import.meta.url), "utf8");
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");

  assert.doesNotMatch(savePage, /method: "PUT"|admin-save-replace/u);
  assert.match(savePage, /readOnly/u);
  assert.match(savePage, /studio.preview.anify.ai\/player-saves/u);
  assert.match(threadsPage, /getCodexThreads/u);
  assert.match(threadsPage, /while \(cursor\)/u);
  assert.doesNotMatch(threadsPage, /createCodexRun|ChatInput|textarea/u);
  assert.doesNotMatch(layout, /Anify Admin|当前用户数据工具|存档数据|Codex 会话|返回 Anify/u);
  assert.match(root, /ONBOARDING_OPTIONAL_PATHS = \["\/admin"\]/u);
});

test("admin visual system keeps professional light and dark themes above the global reset", () => {
  const styles = readFileSync(new URL("../src/routes/admin/admin.module.css", import.meta.url), "utf8");

  assert.match(styles, /--admin-bg: #f6f7f9/u);
  assert.match(styles, /:global\(\.dark\) \.shell/u);
  assert.match(styles, /\.adminContent \{[\s\S]*?padding: clamp\([^;]+\) !important;/u);
  assert.match(styles, /\.threadBrowser \{[\s\S]*?grid-template-columns: 320px minmax\(0, 1fr\);/u);
});
