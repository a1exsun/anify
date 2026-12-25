# 文本来源契约与 i18n 规范

本文档定义 `anify-web` 中三类文案的**边界、处理方式与强制规则**。与 [render-boundary.md](./render-boundary.md) 正交：后者管「谁算业务、谁只渲染」，本文管「这段字从哪来、该不该走 i18n」。

---

## 1. 三类文本定义

| 类型 | 名称 | 判定标准 |
|------|------|----------|
| **A** | 壳层 UI 文本 | 不随存档/世界/会话变化；由产品决定措辞；应随用户语言（en/zh）切换 |
| **B** | 静态内容数据 | 随世界或资源包发布；存在于 `public/worlds/{worldId}/` 等元数据 |
| **C** | 运行时 AI/NPC/流式文本 | 由 codex-shell 插件会话和 SSE 在运行时生成；同一上下文每次内容可变 |

## 2. 处理方式

| 类型 | 存储/来源 | 渲染方式 | 语言由谁负责 |
|------|-----------|----------|----------------|
| A | `src/i18n/resources/en.ts` · `zh.ts` | `useAppI18n()` → `t()` | 前端 i18n + 用户语言设置 |
| B | `public/worlds/**/*.json` 等 | 字段直出（可加轻量格式化） | 策划/数据管线 |
| C | WS/API 流式 | 直出 + Markdown/安全渲染 | 模型/服务端（请求层带 locale） |

---

## 3. 强制规则

### 3.1 A 类：必须走 i18n

按钮、标题、Tab、空状态、表单 label/placeholder、固定错误/成功句式、`aria-label` 等壳层文案，**必须**在 `en.ts` 与 `zh.ts` 中添加 key，通过 `t()` 使用。**新增 key 须同时维护两种语言**，禁止单侧缺 key。

### 3.2 A 类：禁止壳层 UI 硬编码

**禁止**将 A 类文案以字面量直接写在 JSX 或组件逻辑中（中/英文均不可）。

**不视为违规的例外**：
- B/C 类文本（按本文§4、§5 处理）
- `t('key', { message })` 中的动态插值部分
- `console.log`、`data-testid`、技术常量、正则、路由 path 等非用户可见字符串
- 刻意不翻译的全球统一专有名词（须在 key 注释中说明）

### 3.3 A 类：禁止业务层使用 `useTranslation`

- 业务代码获取 `t()` **必须**使用 `useAppI18n()`（`@/i18n/useAppI18n`）。
- **唯一例外**：`src/i18n/useAppI18n.ts` 内部封装可使用 `useTranslation`。
- **禁止**在 `src/routes/`、`src/components/`、`src/contexts/`、`src/hooks/` 等路径 `import { useTranslation } from 'react-i18next'`。
- **允许**：非 hook 场景（如根布局）`import i18n from '@/i18n'` 调用 `i18n.changeLanguage` 等 API。

### 3.4 B 类：必须作为 content data

世界剧情、任务名、物品描述、对话树节点正文等，**不得**堆进 `en.ts`/`zh.ts`。由 `WorldContext` / `useWorld*` 等数据管线读取后直出。

若需 B 类多语言：优先数据层方案（分世界目录、JSON `locale` 字段、或嵌套 translations），与壳层 `t()` 分离。

### 3.5 C 类：必须直接渲染

流式/最终 AI、NPC 回复全文，**禁止**整段作为 `t()` 的 key。可配合 `InlineMarkdownText` 或等价安全渲染。

---

## 4. 项目中的主要落点

### A — 壳层 UI

- **资源**：`src/i18n/resources/en.ts`、`zh.ts`；初始化 `src/i18n/index.ts`
- **取用**：`useAppI18n()` 的 `t` / `language` / `setLanguage`
- **典型位置**：`src/routes/**`、`src/components/**`；`adventure.tsx` 中 `t("adventure.page.*")` 等壳层标签；`t("chatSystem.*")` 等系统提示骨架

### B — 静态内容

- **资源**：`public/worlds/**/*.json`（`items.json`、`quests.json`、`dialogues.json`、`areas.json`、`characters.json` 等）
- **取用**：`WorldContext` / `useWorld*`；对话首句来自 `dialogues` 节点 `content`
- **协议字段**：`itemGain`、`systemResult` 等由引擎/后端填充的展示字段——视为内容数据，不是 i18n key

### C — 运行时 AI

- **来源**：`useCharacterChatSession` / `useCodexConversation` 消费的稳定 SSE 消息事件
- **渲染**：`ChatBubble`、`CharacterChatTranscript`、`adventure.tsx` 叙事区、`VoiceChat` 的 `transcript`

---

## 5. 灰区与 Code Review 提示

| 场景 | 归类 | 说明 |
|------|------|------|
| `t('chatSystem.connectionError', { message })` | A + 动态插值 | 句式走 i18n，`message` 为服务端原文——**允许** |
| B/C 同源气泡 | 按来源归类 | 长文可能来自 B 或 C，按数据来源判断，不要求对 C 使用 `t()` |
| 开发用 Mock | 非 A/B/C | 应标注 dev-only；新增生产文案时不可沿用 Mock 模式 |
| 存量 `useTranslation` / 硬编码 | 历史债务 | 新功能**不得**再增加；重构时顺带收敛 |

---

## 6. `useAppI18n` 职责

- **负责**：为 A 类提供 `t`、规范化的 `language`、`setLanguage`（与 `__root` / 设置中的语言切换对齐）。
- **不负责**：B/C 内容语言策略；不替代请求层 `locale` 等模型相关约定。

---

## 7. 待明确项

以下不影响 A/B/C 大方向，建议后续拍板后补入本文或 PR 模板：

| 主题 | 说明 |
|------|------|
| **后端下发的非 world JSON 文案** | 活动公告、运营配置句等：算 B 的延伸还是需单独归类？ |
| **`systemResult` tier 标签** | 「D20 CHECK」等若需随 UI 语言切换，需明确 A key + 数据枚举的组合边界 |
| **缺 key / 单侧语言检测** | 是否启用 `saveMissing`、CI 是否校验 en/zh key 对齐 |
| **C/B 长文 XSS** | 统一 sanitize 策略归属（组件层 vs 工具层） |

---

## 8. 相关路径

- i18n Hook：`src/i18n/useAppI18n.ts`
- i18n 资源：`src/i18n/resources/`、`src/i18n/index.ts`
- 格式化工具：`src/i18n/format.ts`
- 世界数据：`public/worlds/`
- 首页聊天：`src/contexts/GameDataContext.tsx`、`src/hooks/useCharacterChatSession.ts`、`src/components/chat/ChatBubble.tsx`
- 探索对话：`src/components/InteractionDialog.tsx`、`src/components/GalgameDialogBox.tsx`
- 文字冒险：`src/routes/_game/_trpg/adventure.tsx`
