# Anify

[![Verify](https://github.com/a1exsun/anify/actions/workflows/verify.yml/badge.svg?branch=dev)](https://github.com/a1exsun/anify/actions/workflows/verify.yml)

AI 陪伴与 AI 冒险游戏。`apps/web` 是线上产品的完整 Web 端和 Cloudflare Worker，[产品介绍](apps/web/README.md)在它自己的 README 里。

## 运行

需要 `.node-version` 指定的 Node，它自带 Corepack。

```sh
git clone https://github.com/a1exsun/anify.git && cd anify
corepack pnpm install --frozen-lockfile --ignore-scripts
```

新建 `apps/web/.env.local`，填入你自己的 Firebase Web 应用配置。只看登录和注册页时，填任意值即可。

```sh
VITE_FIREBASE_API_KEY=demo
VITE_FIREBASE_APP_ID=demo
VITE_FIREBASE_AUTH_DOMAIN=demo.firebaseapp.com
VITE_FIREBASE_MESSAGING_SENDER_ID=demo
VITE_FIREBASE_PROJECT_ID=demo
VITE_FIREBASE_STORAGE_BUCKET=demo
```

```sh
node --run dev    # http://localhost:5173
```

登录后的内容需要 [Engine](apps/engine/README.md)（默认 `http://localhost:18787`）和 [codex-shell](apps/codex-shell/README.md)（默认 `http://127.0.0.1:28787`），两者连接 Preview 的数据，需要 Cloudflare 账号权限。

## 目录

- `apps/web`：产品，`games/riichi` 是其中的立直麻将小游戏
- `apps/engine`：游戏规则、存档和内容接口，跑在 Cloudflare Workers
- `apps/codex-shell`：运行 Codex 对话的 Worker 和容器
- `apps/studio`：编辑和发布世界内容的创作后台，见它的 [README](apps/studio/README.md)
- `apps/ue`：Unreal Engine 的公寓场景和人物框架，以及把网页包提供给探索页的 Worker，见它的 [README](apps/ue/README.md)
- `tools/e2e-overlay`：UE 场景的调试面板，只用于开发

## 提交

```sh
git config core.hooksPath .githooks
node --run hygiene && node --run check && node --run test
(cd apps/web && node --run ci:guard)
(cd apps/web && node --run test:e2e && node --run test:e2e:build)     # 首次先运行 ./node_modules/.bin/playwright install chromium webkit
(cd apps/engine && node --run check && node --run test)
(cd apps/codex-shell && node --run check && node --run test)
(cd apps/ue && node --run check && node --run test)
(cd apps/studio && node --run verify)    # 需要上面的 6 个 Firebase 变量
(cd apps/studio && node --run test:e2e)  # Studio 的浏览器测试
```

提交信息用英文 Conventional Commits。推送到 `preview` 分支会由 [deploy-web.yml](.github/workflows/deploy-web.yml)、[deploy-engine.yml](.github/workflows/deploy-engine.yml)、[deploy-codex-shell.yml](.github/workflows/deploy-codex-shell.yml)、[deploy-studio.yml](.github/workflows/deploy-studio.yml) 和 [deploy-ue.yml](.github/workflows/deploy-ue.yml) 发布预览，发布完成后 [acceptance.yml](.github/workflows/acceptance.yml) 用验收账号在预览上走一遍。npm 上的 Codex 插件包由 [publish-codex-plugins.yml](.github/workflows/publish-codex-plugins.yml) 手动发布。

## 许可

原创代码采用 [MITNC-1.0](LICENSE)。它是源码可用许可，不是 OSI 认可的开源许可，被排除的主体以正文为准。图片素材、UE 资产和生成它们的家具脚本保留所有权利，不在授权范围内，见[素材版权](docs/provenance.md)。第三方代码保留各自的许可，见[清单](docs/provenance.md)。
