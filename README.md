# Anify

[![Verify](https://github.com/a1exsun/anify/actions/workflows/verify.yml/badge.svg?branch=dev)](https://github.com/a1exsun/anify/actions/workflows/verify.yml)

AI 陪伴与 AI 冒险游戏。`apps/web` 是线上产品的完整 Web 端和 Cloudflare Worker，[产品介绍](apps/web/README.md)在它自己的 README 里。

## 运行

需要 `.node-version` 指定的 Node，它自带 Corepack。版本不对时安装会失败。没有这个版本时，用 nvm 安装。

```sh
git clone https://github.com/a1exsun/anify.git && cd anify
nvm install "$(cat .node-version)"    # 已经是这个版本时跳过
corepack pnpm install --frozen-lockfile --ignore-scripts
```

新建 `apps/web/.env.local`，填入你自己的 Firebase Web 应用配置和三个网址，缺一个就无法启动。只看登录和注册页时，填任意值即可。要真的登录，先在你的 Firebase 项目里启用邮箱密码登录；注册后必须验证邮箱才能登录。

```sh
VITE_FIREBASE_API_KEY=demo
VITE_FIREBASE_APP_ID=demo
VITE_FIREBASE_AUTH_DOMAIN=demo.firebaseapp.com
VITE_FIREBASE_MESSAGING_SENDER_ID=demo
VITE_FIREBASE_PROJECT_ID=demo
VITE_FIREBASE_STORAGE_BUCKET=demo
VITE_WEB_ORIGIN=https://web.example.com
VITE_STUDIO_ORIGIN=https://studio.example.com
VITE_ADVENTURE_MEDIA_ORIGIN=https://engine.example.com
```

```sh
node --run dev    # http://localhost:5173
```

登录后的内容需要 [Engine](apps/engine/README.md)（默认 `http://localhost:18787`）和 [codex-shell](apps/codex-shell/README.md)（默认 `http://127.0.0.1:28787`），两者连接 Preview 的数据，只有维护者的账号能用。它们也不接受你自己的 Firebase 项目签发的登录。

没有维护者账号时可以：

- 打开 Web 和 [Studio](apps/studio/README.md) 的登录页
- 构建并游玩[立直麻将](apps/web/games/riichi/README.md)
- 启动[本机 Engine](apps/engine/README.md#without-cloudflare-access)，直接调用它的接口。Web 目前接不上它
- 运行「提交」一节的全部检查和测试

以下内容需要维护者账号：

- 登录后的首页、冒险、战斗和公寓场景
- Studio 登录后的内容
- 连接 Preview 数据的 Engine 和 codex-shell，后者还需要 Docker

## 目录

- `apps/web`：产品，`games/riichi` 是其中的立直麻将小游戏
- `apps/engine`：游戏规则、存档和内容接口，跑在 Cloudflare Workers
- `apps/codex-shell`：运行 Codex 对话的 Worker 和容器
- `apps/billing`：账户用量、月卡兑换和订阅计费，跑在 Firebase Functions，见它的 [README](apps/billing/README.md)
- `apps/studio`：编辑和发布世界内容的创作后台，见它的 [README](apps/studio/README.md)
- `apps/ue`：Unreal Engine 的公寓场景和人物框架，以及把网页包提供给探索页的 Worker，见它的 [README](apps/ue/README.md)
- `tools/e2e-overlay`：UE 场景的调试面板，只用于开发

## 提交

```sh
git config core.hooksPath .githooks
node --run hygiene && node --run check && node --run test
(cd apps/web && node --run ci:guard)     # 需要上面的 9 个变量
(cd apps/web && node --run test:e2e && node --run test:e2e:build)     # 首次先运行 ./node_modules/.bin/playwright install chromium webkit
(cd apps/web/games/riichi && node --run build && node --run test:e2e)
(cd apps/engine && node --run check && node --run test)
(cd apps/codex-shell && node --run check && node --run test)
(cd apps/ue && node --run check && node --run test)
(cd apps/billing && node --run check && node --run test && node --run release)   # 需要 Java 25
(cd apps/studio && node --run verify)    # 需要 apps/studio/README.md 里的变量
(cd apps/studio && node --run test:e2e)  # Studio 的浏览器测试
```

远程只有 `dev` 和 `preview` 两个分支，`dev` 与 `preview` 相同或领先于它。外部贡献先 fork，再向 `dev` 提 Pull Request。

提交信息用英文 Conventional Commits。标题共 80 到 200 个字符，冒号后的首字母大写，并写清为什么改。运行过上面第一条命令并装好依赖后，不合规则的提交会被 `.githooks` 拦下；Verify 不检查提交信息。例如：

```text
fix(web): Correct a typo on the login page, because the text there named a button that does not exist
```

上面的检查由 [verify.yml](.github/workflows/verify.yml) 在 Pull Request 和推送到 `dev` 时跑一次，部署不再重跑。`dev` 上较新的推送会取消还没跑完的上一次；要发布被取消的提交，先在 Actions 里重跑它的 Verify。

发布时先等 `dev` 上这个提交的 Verify 通过，再把 `preview` 快进到同一个提交。没有通过的 Verify，部署会在开头失败并写明原因。推送到 `preview` 后，只有文件有改动的应用会重新部署，各应用同时开始，由 [deploy-web.yml](.github/workflows/deploy-web.yml)、[deploy-engine.yml](.github/workflows/deploy-engine.yml)、[deploy-codex-shell.yml](.github/workflows/deploy-codex-shell.yml)、[deploy-billing.yml](.github/workflows/deploy-billing.yml)、[deploy-studio.yml](.github/workflows/deploy-studio.yml) 和 [deploy-ue.yml](.github/workflows/deploy-ue.yml) 完成。全部成功后 [acceptance.yml](.github/workflows/acceptance.yml) 用验收账号在预览上走一遍。npm 上的 Codex 插件包由 [publish-codex-plugins.yml](.github/workflows/publish-codex-plugins.yml) 手动发布，同样要求这个提交的 Verify 已经通过。

fork 默认只会用到 Verify。推送 `preview` 需要先设好自己的变量和密钥，否则部署会列出缺少的名字并停下。要部署自己的一套，见 [Self-hosting](docs/self-hosting.md)。

## 许可

原创代码采用 [MITNC-1.0](LICENSE)。它是源码可用许可，不是 OSI 认可的开源许可，被排除的主体以正文为准。图片素材、UE 资产和生成它们的家具脚本保留所有权利，不在授权范围内，见[素材版权](docs/provenance.md)。第三方代码保留各自的许可，见[清单](docs/provenance.md)。
