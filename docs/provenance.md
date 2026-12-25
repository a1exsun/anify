# 来源清单

仓库里的每个文件都要在此登记，`node --run build` 会检查。规则如下：

- 以 `/` 结尾的条目只覆盖该目录里的源码文本：`ts`、`js`、`mjs`、`css`、`html`、`json`、`md`。
- 其他文件一律逐个登记，包括图片、字体、音视频、模型、没有扩展名或格式不明的文件，以及 UE 的 `uproject`、`ini`、`uasset` 和 `umap`。以 base64 嵌入文件的源码也要逐个登记。
- 名为源码而内容是二进制的文件，登记了也不收。
- UE 的打包和生成内容，以及引擎目录里的内容，登记了也不收。改名的 `pak` 和 `utoc` 会按文件标记认出。

检查只看路径和内容，认不出换了目录的引擎资产、示例或商城资产，也不能证明登记属实。逐个登记时要写明作者、来源和许可，由维护者核对。

| 路径 | 来源 |
| --- | --- |
| `.githooks/commit-msg` | 通用 commitlint 样板，只有一行调用 |
| `.github/workflows/verify.yml` | 为本仓新写。运行时引用 GitHub 官方的 `actions/checkout` v7.0.1 、`actions/setup-node` v7.2.0 和 `actions/upload-artifact` v7.0.2，按完整提交号固定，代码没有复制进本仓 |
| `.gitignore` | 为本仓新写 |
| `.node-version` | 为本仓新写 |
| `LICENSE` | 正文取自 [the-shop/mitnc](https://github.com/the-shop/mitnc) 提交 `c60939f`（LICENSE blob `52c7eee`），只改了版权行，由测试核对。上游原文的 SHA-256 为 `2090f6c6012b88de074e5c60de0a0fcd54bccae4b6250be747ebe0e90c9dfb71` |
| `README.md` | 为本仓新写 |
| `apps/home/src/adventure-entry.test.ts` | 为本仓新写，部分场景参照旧 anify-web 的 `tests/adventure-entry.test.ts` |
| `apps/home/src/adventure-entry/api-error.ts` | 搬自旧 anify-web 中团队自有的 `src/lib/api-error.ts`，内容未改，不含第三方代码 |
| `apps/home/src/adventure-entry/mutation-gate.ts` | 搬自旧 anify-web 中团队自有的 `src/adventure-entry/mutation-gate.ts`，只改了 `api-error.ts` 的导入路径，不含第三方代码 |
| `apps/home/src/adventure-entry/refusals.ts` | 搬自旧 anify-web 中团队自有的 `src/adventure-entry/refusals.ts`，只改了 `api-error.ts` 的导入路径，不含第三方代码 |
| `apps/home/index.html` | 为本仓新写 |
| `apps/home/package.json` | 为本仓新写 |
| `apps/home/vite.config.ts` | 为本仓新写 |
| `apps/home/src/main.tsx` | 为本仓新写。只把迁入的组件接到路由上，页面和面板内容写明尚未迁入 |
| `apps/home/src/slots.tsx` | 为本仓新写。三个没有迁入的原组件的插槽和朴素占位容器，没有搬用它们的代码 |
| `apps/home/src/i18n/useAppI18n.ts` | 为本仓新写，函数名和已有文案键沿用原版，文案只有这里用到的几条 |
| `apps/home/src/index.css` | 迁自原版 `src/index.css`，只取 Dock 边距、`.bottom-nav`、`.top-nav`、手机安全区变量和 `.mobile-overlay-frame`，规则未改。背景色为新写 |
| `apps/home/src/components/AppDock.tsx` | 迁自原版同路径文件。Dock 底座改用插槽，按钮和链接加了无障碍名称，中间图标外加了按钮以支持键盘 |
| `apps/home/src/components/GameDock.tsx` | 迁自原版同路径文件。改动同上，另去掉测试专用的跳过动画开关 |
| `apps/home/src/components/GameOverlayPanel.tsx` | 迁自原版同路径文件。玻璃改用插槽，加了对话框语义和内容过高时的滚动修正，去掉对 3D 场景输入的锁定，因为场景没有迁入 |
| `apps/home/src/components/panels/GamePanel.tsx` | 迁自原版同路径文件。面板内容改由外部传入。地图暂用同一外框，原版地图有自己的外框，还没有迁入 |
| `apps/home/src/components/panels/panelSize.ts` | 迁自原版同路径文件，未改 |
| `apps/home/src/stores/panelStore.ts` | 迁自原版同路径文件，只改了导入路径 |
| `apps/home/src/types/interaction.ts` | 迁自原版同路径文件，只取 `PanelType` 和 `PanelConfig` |
| `apps/home/src/game-host/contract.ts` | 迁自原版网页中团队自有的游戏入口协议，按 MITNC-1.0 授权，不含游戏包和素材 |
| `apps/home/src/game-host/handshake.ts` | 迁自原版网页中团队自有的游戏通信模块，MITNC-1.0。增加端口存在性检查 |
| `samples/verification-page/` | 为本仓新写，不含图片、字体、音频或模型。`public/sw.js` 和 404 页的脚本 `src/not-found.ts` 只用来让旧预览的后台脚本退役，没有搬用旧代码，只用到它的一个缓存名和它的登录、注册地址 |
| `samples/verification-page/public/_headers` | 为本仓新写的响应头规则 |
| `commitlint.config.js` | 通用 commitlint 样板，继承 `@commitlint/config-conventional`，另设本仓的几条规则 |
| `deploy/` | 为本仓新写，只有一个不含账户信息的目标配置 |
| `docs/` | 为本仓新写 |
| `e2e/` | 为本仓新写 |
| `packages/core/` | 为本仓新写，没有搬用旧仓代码。骰子混合函数是 Tommy Ettinger 发布到公有领域的 mulberry32 算法，自行实现 |
| `package.json` | 为本仓新写 |
| `playwright.config.ts` | 为本仓新写 |
| `pnpm-lock.yaml` | 由固定版本的 pnpm 从 registry.npmjs.org 生成 |
| `pnpm-workspace.yaml` | 为本仓新写 |
| `samples/starter/` | 为本仓新写的原创短篇和数据，没有使用旧仓的世界观、角色或素材 |
| `scripts/` | 为本仓新写 |
| `tools/e2e-overlay/` | 为本仓新写的悬浮调试工具，演示画面由代码绘制，没有第三方代码和 UE 内容。`src/protocol.js` 的字段检查函数 `hasKeys` 早期与旧仓的同类函数相同，现已重写 |
| `tools/progress/` | 为本仓新写的进度看板，图标为手写 SVG，没有第三方代码。`index.html` 的建节点函数 `el` 已重写，但结构仍与旧仓的同类函数相近 |
| `tsconfig.json` | 为本仓新写 |

## 第三方依赖

`samples/verification-page` 的产物不含第三方运行时代码。`apps/home` 的产物包含下面标为“运行时”的包和它们的依赖；它目前只在本机和 CI 里构建，不对外提供下载。对外提供前，要随产物附上这些包的许可声明。

| 包 | 用途 | 包内声明的许可 |
| --- | --- | --- |
| `@commitlint/cli`、`@commitlint/config-conventional` | 检查提交信息 | MIT |
| `@playwright/test` | 真实浏览器测试 | Apache-2.0 |
| `@tanstack/react-router` | `apps/home` 运行时：路由 | MIT |
| `lucide-react` | `apps/home` 运行时：图标 | ISC |
| `motion` | `apps/home` 运行时：进出场动画 | MIT |
| `react`、`react-dom` | `apps/home` 运行时：界面 | MIT |
| `zustand` | `apps/home` 运行时：面板状态 | MIT |
| `tailwindcss`、`@tailwindcss/postcss` | 生成 `apps/home` 的样式 | MIT |
| `@types/node`、`@types/react`、`@types/react-dom` | 类型声明 | MIT |
| `typescript` | 类型检查 | Apache-2.0 |
| `vite` | 开发服务和构建 | MIT |
| `wrangler` | 在本机运行 Workers 运行时做回滚演练；`scripts/publish.ts` 用它上传、切换和回滚预览的版本 | MIT OR Apache-2.0 |

## 许可状态

[MITNC-1.0](../LICENSE) 只适用于 Anify 贡献者有权授权的原创代码和素材。第三方内容不在其内，各自的许可和声明原样保留。加入非原创内容前，先在上表写明来源和许可。

维护者已确认，有权以 MITNC-1.0 授权首版的以下内容，其中包括 AI 辅助创作的部分：

- 首版新写的代码。
- 重写后的 `hasKeys` 和 `el` 两个函数。上表写明的相似之处仍是事实。重写者自述动手前没有看原函数体，这一点无法从仓库核实。
- `samples/starter/` 的入门故事和数据。

这项确认不包括旧仓的内容和历史、没有登记或核对过的素材，以及之后加入的内容。后加的内容要另行登记和确认。

维护者后来单独确认：旧 anify-web 中团队自有的界面代码，包括其他贡献者写的部分，全部有权按 MITNC-1.0 公开。这是另一次确认，不改变上面首版授权的范围。

- 它只涉及团队自有的界面代码，不包括旧仓的提交历史、其他旧仓、图片和音乐等素材，也不包括任何第三方代码。
- 液态玻璃的上游来源、GSAP、Live2D 以及其他第三方代码和素材，仍要逐项独立核查来源和许可。旧代码里混有第三方内容的文件，核查完之前不能搬入。
- Dock 底座 `ui/dock.tsx` 没有迁入：它的结构、常量和接口与 Magic UI 的 Dock 组件高度相似，还用到 GSAP。玻璃组件 `ui/liquid-glass*` 改写自 shuding/liquid-glass，也没有迁入。`apps/home/src/slots.tsx` 给它们留了插槽。
- 已迁入的旧界面代码逐项列在上表。新增文件需先核对来源和许可。
