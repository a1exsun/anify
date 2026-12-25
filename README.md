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

登录后的内容需要 Engine（默认 `http://localhost:18787`）和 codex-shell（默认 `http://127.0.0.1:28787`），两者还没有迁入本仓。

## 目录

- `apps/web`：产品，`games/riichi` 是其中的立直麻将小游戏
- `packages/core`、`samples/starter`：冒险规则和一段示例冒险
- `tools/e2e-overlay`：UE 场景的调试面板，只用于开发

## 提交

```sh
git config core.hooksPath .githooks
node --run hygiene && node --run check && node --run test
cd apps/web && node --run ci:guard
```

提交信息用英文 Conventional Commits。推送到 `preview` 分支会由 [deploy-web.yml](.github/workflows/deploy-web.yml) 发布预览。

## 许可

原创代码采用 [MITNC-1.0](LICENSE)。它是源码可用许可，不是 OSI 认可的开源许可，被排除的主体以正文为准。图片素材保留所有权利，不在授权范围内，见[素材版权](apps/web/ASSETS.md)。第三方代码保留各自的许可，见[清单](docs/provenance.md)。
