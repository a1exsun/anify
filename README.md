# Anify Open

[![Verify](https://github.com/a1exsun/anify/actions/workflows/verify.yml/badge.svg?branch=dev)](https://github.com/a1exsun/anify/actions/workflows/verify.yml)

## 原产品迁移

第一阶段把原有 Web、Studio、Engine 和 UE 整体迁到 pnpm 工作区的 `apps/`。先保留各产品的交互和服务协议，复用原 GitHub Actions 与 Cloudflare 目标。每个产品只保留一个发布来源。公开仓仅接收已核权、脱敏的文件，逐提交检查作者、提交者、消息、路径和内容，不导入私有历史。

验收以原 Preview 为基准，覆盖 Firebase 登录与退出、Worker 绑定、容器启动、LLM 流式回复、探索和冒险存档。用相同账号条件和设备尺寸对照原版，记录差异并演练回滚。当前 Web 整迁构建已在 Preview 运行，公开仓尚未接管发布。

原版验收通过后再规划框架与模组。范围限于探索世界的场景、增量小游戏和 Adventure 内的世界。用户模组与官方框架分开，每次拆分复用第一阶段的验收流程。

## 本地工程样例

打开 [Actions](https://github.com/a1exsun/anify/actions/workflows/verify.yml)，选择成功的 dev 推送，下载页面底部的 `starter-<提交号>`。解压后进入包含 `index.html` 的目录，运行 `python3 -m http.server 8080 --bind 127.0.0.1`，打开 [本地冒险](http://127.0.0.1:8080/adventure/)。接下灯芯任务，翻找木箱，装备防滑靴，再走上防波堤进行 D20 检定。刷新可继续。

这个下载包用于验证框架和独立样例。下载包不包含线上产品。

## 添加独立冒险

复制 `samples/starter/adventure.json` 到 `samples/<新目录>/adventure.json`，将顶层 `id` 改为唯一值。运行 `node scripts/samples.ts` 即可检查全部冒险的场景跳转、任务、物品引用和重复 ID，无需启动网页。破坏旧存档兼容性时递增 `revision`。

提交前在 [来源清单](docs/provenance.md) 登记新目录和许可。CI 自动检查新样例。网页当前只加载 starter，添加目录不会替换默认故事。

## 仓库结构

Anify 新框架的起点。目前有这些部分：

- `packages/core`：纯规则，包含 D20 检定、任务、物品、装备、奖励和存档校验。它不依赖浏览器、网络或任何样例。
- `samples/starter`：一段原创短冒险，只有一个 JSON 文件。改完后执行 `node --run build`，写错的地方会逐条列出。
- `apps/home`：早期界面验证。目前有底部和顶部 Dock、面板外框，用 `node --run dev:home` 打开。页面和面板内容还没有迁入，玻璃和 Dock 底座是占位容器，原因见[来源清单](docs/provenance.md#许可状态)。
- `samples/verification-page`：竖屏工程验证页，不是产品界面；以及 `/adventure/` 下的本地冒险样例。
- `deploy/preview`：首个预览的目标配置。仅用于验证页演练，不用于发布产品，见[说明](docs/preview-release.md)。
- `tools/progress`：小时交付看板，执行 `node tools/progress/hourly.mjs ../anify-progress.html` 后打开生成的 HTML，用法见[说明](tools/progress/README.md)。
- `tools/e2e-overlay`：UE 悬浮调试面板，只用于开发和测试构建。本仓只带模拟演示；面板已在仓外的独立测试场景里连上真实 UE，范围见[说明](tools/e2e-overlay/README.md)。

网页和样例按固定规则在本地运行，不含 AI，也不含 UE。小镇、AI 陪伴和 UE 场景都还没有接入。

原产品目录为 `apps/web`，公开前仍需核查代码和素材来源，见[验证清单](docs/verification.md#原版界面迁移门槛)。

## 开始

需要 `.node-version` 指定的 Node（自带 Corepack）、本机 Google Chrome，以及 Playwright 的 WebKit。

请用 `git clone` 取得代码。构建、测试和发布检查要读取 Git 信息，下载的 ZIP 用不了。

```sh
corepack pnpm install --frozen-lockfile --ignore-scripts
git config core.hooksPath .githooks
node --run dev
```

第一次跑浏览器测试前，如果缺少 WebKit，执行 `node_modules/.bin/playwright install webkit`。

提交前执行 `node --run verify`。各命令的范围见[验证清单](docs/verification.md)，文件来源见[来源清单](docs/provenance.md)。

## 约定

- 只通过 `corepack pnpm` 安装依赖。版本写死，不运行生命周期脚本。
- 提交信息用英文 Conventional Commits，由 commitlint 检查。
- 不提交密钥、账号标识、本机路径或来源不明的素材。新文件要登记来源。

## 许可

原创代码和素材采用 [MITNC-1.0](LICENSE)（`LicenseRef-MITNC-1.0`）。

- 这是源码可用（source-available）许可，不是 OSI 认可的开源许可，因为它排除了特定主体。
- 除被排除的主体外，任何人都可以使用、修改、分发和销售，商业用途也可以。
- 被排除的是 Anthropic, PBC、其关联公司，以及为其利益运行的人员、爬虫和系统。独立使用者可以为自己的目的选用任何工具处理本仓内容。准确范围以许可正文为准。
- 再分发时要保留版权声明、许可声明和第 2 节。

第三方依赖各自保留原许可，见[来源清单](docs/provenance.md)。
