# Anify

[![Verify](https://github.com/a1exsun/anify/actions/workflows/verify.yml/badge.svg?branch=dev)](https://github.com/a1exsun/anify/actions/workflows/verify.yml)

AI 陪伴与 AI 冒险游戏。`apps/web` 是线上产品的完整 Web 端和 Cloudflare Worker，见它的 [README](apps/web/README.md)。

## 运行

需要 `.node-version` 指定的 Node，它自带 Corepack。版本不对时安装会失败。没有这个版本时，用 nvm 安装。从克隆到打开页面一共下载约 550 MB。

```sh
git clone https://github.com/a1exsun/anify.git && cd anify
nvm install "$(cat .node-version)"    # 已经是这个版本时跳过
corepack pnpm install --frozen-lockfile --ignore-scripts
```

```sh
node --run dev    # 几秒后打开 http://localhost:5173
```

一条命令在本机启动产品，不需要任何账号、密钥、Docker 或 Java，也不连接我们的线上服务。Ctrl+C 停止全部。

用终端里打印的测试账号登录，或在页面上自己注册。登录页是真的，后面是 Firebase 官方的登录模拟器。它不发邮件：验证邮箱和重设密码的链接会打印在终端。

| 参数 | 作用 |
| --- | --- |
| `node --run dev -- --port 6100` | 换一整套端口，从这个数字起连续五个。每套端口有自己的数据，可以同时开几套 |
| `node --run dev -- --reset` | 清空这套数据再启动，ChatGPT 的登录会留下 |
| `node --run dev -- --at battle` | 直接从某个状态开始，这里是序章的战斗。启动后也可以打开 `/__local/go/battle`，状态的名字会印在终端里。它们按示例世界写成，换成别的世界后有些到不了，会写明日志在哪里 |
| `node --run dev -- --empty` | 不带示例世界和示例房间，只有框架。登录后页面会说明还没有世界，去创作台新建一个，提交并合并后刷新就能开始。这套数据里已经有世界时，加上 `--reset`。`worlds/` 里没有世界时自动这样启动 |

数据在 `.local/<端口>/`，不进 Git。

改了代码，要不要重新启动看改的是哪里：

- `apps/web/src` 和创作台的页面：马上生效，浏览器自己刷新。
- 小游戏和 `apps/studio/module-page`：重新打开那个游戏或页面。
- `apps/engine`（含提示词）、`apps/codex-shell`、`apps/studio/worker`、`packages`、`rooms/`、`worlds/`、`characters/` 和 `tools/local`：按 Ctrl+C 停止，再运行一次 `node --run dev`。存档还在，只有改动让旧数据不能用时才加 `--reset`。

背景音乐和正式世界 `anthromyth` 的大部分图片、视频不在仓库里。没有音乐时页面不显示音乐按钮，人物缺图时显示名字的首字，这都是正常的。怎样放自己的，见[公开文件](apps/engine/README.md#public-files)。

手机不能通过 Wi-Fi 打开它：浏览器只对 HTTPS 和 localhost 提供聊天和公寓需要的功能。安卓手机可以用 USB 连接，运行 `adb reverse tcp:5173 tcp:5173`，5174 到 5177 同样，再在手机上打开同一个地址。小游戏和 AI 造房间、写世界时手机打开的页面，地址是 `127.0.0.1`，也包括在内。这个办法没有实测过。

本机没有接入模型：Codex、规则和存档都是真的，只有模型的回复是固定的。页面为此自动打开调试模式，旁边或底部有开发者用的调试面板。新存档从 `apps/engine/wrangler.jsonc` 的 `HOME_WORLD_ID` 开始，现在是示例世界[灯湾](worlds/lantern-bay/world.json)；它不在 `worlds/` 里时用按名字排第一个的世界。

创作 AI 在本机也只有固定回复：`http://localhost:5173/__local/models/v1` 是一个假服务商，支持 OpenAI Responses、Chat Completions 和 Anthropic Messages，密钥填任意值。它按 `tools/local/room-script.ts` 分几次搭一间卧室，按 `tools/local/world-script.ts` 写一个风停了的山谷，加了照片就把照片用进去。在设置里打开“聊天和冒险也用这个连接”再关掉调试模式，它也扮演主持人和人物，回复和调试模式一样。要看出错的样子，把模型选成 `fail-401`、`fail-402`、`fail-404`、`fail-429`、`fail-500`、`fail-cut`（中途断开）或 `fail-slow`（20 秒后才回）。它也画图，每次都是同一个占位小人；画图的模型另有 `fail-refused`（以违反规则为由拒绝）和 `fail-opaque`（背景不透明）。

有 ChatGPT 付费套餐的开发者可以不用 API Key 就试真的模型，用的是套餐里包含的额度，**每次对话都会用掉一些**：

1. 运行 `node --run dev`，登录后打开“设置”里的“创作 AI”，连接方式选“ChatGPT”，点“用 ChatGPT 继续”。
2. 在 OpenAI 的页面登录，选好工作区，允许 Anify 使用 ChatGPT 套餐。完成后自动回到设置页。
3. 选一个模型，点“测试连接”，再点“保存并使用”。这时只有创作页用它。
4. 要让聊天和冒险也用，打开同一页的“聊天和冒险也用这个连接”，再到“开发”里关掉调试模式。每一轮会问模型好几次，用得更多。

它走 OpenAI 给本机工具的[正式授权](https://developers.openai.com/siwc/token-sharing-open-source)，只在本机版里有：公开的网站要先向 OpenAI 申请。登录要在运行它的这台电脑的浏览器里做，地址用 `localhost`。令牌存在 `.local/<端口>/chatgpt.json`，只有你的系统账号能读，网页拿不到，`--reset` 也不会删它。要断开，在同一个地方点“退出登录”。用量到上限时会停下并说明，不会改用别的付费方式。套餐不能画图，立绘要另选一个服务。出错的编号打印在终端里。

`rooms/` 里的房间每次启动都会检查并发布，可以从公寓进去。改了房间的文件，重新运行这条命令就能看到；没通过检查时，启动会停下并写明原因。自己加一间，见[不用 AI 加房间或世界](CONTRIBUTING.md#不用-ai-加房间或世界)。

创作台在 http://localhost:5174 ，用同一个账号登录。在那里提交一个世界，再像下面的房间一样合并它的 PR，就能在本机的冒险里选到。

电脑上的 AI 可以替你造房间和冒险世界。启动后把创作台的 MCP 地址加给它，以 Claude Code 为例：

```sh
claude mcp add --transport http anify-studio http://localhost:5174/mcp --header "Authorization: Bearer local"
```

`local` 代表上面的测试账号，只在本机有效。AI 会给你一个链接，在这台电脑的浏览器里打开并一直开着，房间或世界就在那个页面里一步步出现，底部写着 AI 正在做什么。房间可以拖动转着看，第一次改动存好后出现“进公寓试玩”，点开就能从公寓的门走进这份草稿。世界的页面写着还差几处，全部改好后出现“试玩”。

部署后，提交房间或世界就是向这个仓库的 `dev` 提 PR。本机有一个替身代替 GitHub，不会真的开 PR，它给出的 PR 地址也打不开。看地址末尾的编号，打开 http://localhost:5173/__local/merge/1 就合并 1 号 PR，房间随后出现在公寓的门上，世界出现在冒险的选择里。打开 `/__local/revert/<房间或世界的编号>` 就撤回。合并过的会留在这套数据里，没合并的 PR 停止后就没有了。

公寓默认是写明“替代画面”的简单页面，可以从挂画进入绘画冒险，也能进房间再回来。自己用 Unreal Engine [打过网页包](apps/ue/README.md)后，重新运行这条命令就显示真的公寓。

## 目录

- `apps/web`：产品，`games/` 是小游戏：网页版立直麻将 `riichi`、在公寓桌子上玩的 `riichi-3d` 和示例 `tic-tac-toe`。自己做一个见[说明](apps/web/games/README.md)
- `apps/engine`：游戏规则、存档和内容接口，跑在 Cloudflare Workers
- `apps/codex-shell`：运行 Codex 对话的 Worker 和容器
- `apps/billing`：账户用量、月卡兑换和订阅计费，跑在 Firebase Functions，见它的 [README](apps/billing/README.md)
- `apps/studio`：编辑和发布世界内容的创作后台，见它的 [README](apps/studio/README.md)
- `apps/ue`：Unreal Engine 的公寓场景和人物框架，以及把网页包提供给探索页的 Worker，见它的 [README](apps/ue/README.md)
- `packages/module-contract`：世界和房间的格式，类型和发布检查都由它得出，各应用直接引用源文件
- `rooms`：玩家能进的房间，每个文件夹一个，大多由作者的 AI 通过创作台提交，见[说明](apps/studio/docs/modules.md)。`pink-room` 是由代码生成的示例，规格写在 `packages/module-contract/src/room.ts`
- `worlds`：玩家能进的冒险世界，每个文件夹一个，里面是 `world.json` 和自带的图片。`lantern-bay` 是示例，规格写在 `packages/module-contract/src/world.ts`
- `characters`：玩家能聊天的人物，每个文件夹一个，里面是 `character.json` 和透明背景的立绘。`lynn`、`lyra`、`thera` 是官方的三个，规格写在 `packages/module-contract/src/character.ts`
- `tools/local`：上面的一条命令，在一个进程里启动各个 Worker、登录和网页

## 提交

想参与，先看[参与 Anify](CONTRIBUTING.md)，不写代码也可以。

```sh
git config core.hooksPath .githooks
node --run hygiene && node --run check && node --run test
(cd tools/local && node --run check && node --run test)     # 首次先运行 ./node_modules/.bin/playwright install chromium webkit
(cd apps/web && node --run ci:guard)     # 需要 apps/web/README.md 里的 9 个变量，填任意值即可
(cd apps/web && node --run test:e2e && node --run test:e2e:build)     # 首次先运行 ./node_modules/.bin/playwright install chromium webkit
corepack pnpm --filter './apps/web/games/*' --if-present --workspace-concurrency=1 run test:e2e     # 每个带浏览器测试的小游戏
(cd apps/engine && node --run check && node --run test)
(cd apps/codex-shell && node --run check && node --run test)
(cd apps/ue && node --run check && node --run test)
(cd apps/billing && node --run check && node --run test && node --run release)   # 需要 Java 25
(cd apps/studio && node --run verify)    # 需要 apps/studio/README.md 里的变量
(cd apps/studio && node --run test:e2e)  # Studio 的浏览器测试
```

远程只有 `dev` 和 `preview` 两个长期分支，`dev` 与 `preview` 相同或领先于它。外部贡献先 fork，再向 `dev` 提 Pull Request。创作台提交的房间、世界和人物用临时分支 `module/rooms/<编号>`、`module/worlds/<编号>` 和 `module/characters/<编号>`，PR 关闭后自动删除。它们合并进 `dev` 后几分钟内上线，不等发布。

提交信息用英文 Conventional Commits。标题共 80 到 200 个字符，冒号后的首字母大写，并写清为什么改。运行过上面第一条命令并装好依赖后，不合规则的提交会被 `.githooks` 拦下，带真实邮箱的提交会在推送时被拦下；Verify 不检查提交信息。例如：

```text
fix(web): Correct a typo on the login page, because the text there named a button that does not exist
```

上面的检查由 [verify.yml](.github/workflows/verify.yml) 在 Pull Request 和推送到 `dev` 时跑一次，部署不再重跑。改了 `rooms/`、`worlds/` 或 `characters/` 的 Pull Request 由 [modules.yml](.github/workflows/modules.yml) 检查，只改这三处时不跑 Verify。其中 `play` 用本机的启动方式玩游戏，在本机跑它：`cd apps/web && node_modules/.bin/playwright test -c playwright.acceptance.config.ts`。`dev` 上较新的推送会取消还没跑完的上一次；要发布被取消的提交，先在 Actions 里重跑它的 Verify。

发布时先等 `dev` 上这个提交的 Verify 通过，再把 `preview` 快进到同一个提交。没有通过的 Verify，部署会在开头失败并写明原因。推送到 `preview` 后，只有文件有改动的应用会重新部署，各应用同时开始，由 [deploy-web.yml](.github/workflows/deploy-web.yml)、[deploy-engine.yml](.github/workflows/deploy-engine.yml)、[deploy-codex-shell.yml](.github/workflows/deploy-codex-shell.yml)、[deploy-billing.yml](.github/workflows/deploy-billing.yml)、[deploy-studio.yml](.github/workflows/deploy-studio.yml) 和 [deploy-ue.yml](.github/workflows/deploy-ue.yml) 完成。全部成功后 [acceptance.yml](.github/workflows/acceptance.yml) 用验收账号在预览上做一次短检查：登录、重置存档、聊天、公寓、冒险走一步、登出。它只查部署和配置。npm 上的 Codex 插件包由 [publish-codex-plugins.yml](.github/workflows/publish-codex-plugins.yml) 手动发布，同样要求这个提交的 Verify 已经通过。

fork 默认只会用到 Verify。推送 `preview` 需要先设好自己的变量和密钥，否则部署会列出缺少的名字并停下。要部署自己的一套，见 [Self-hosting](docs/self-hosting.md)。

## 许可

原创代码采用 [MITNC-1.0](LICENSE)。它是源码可用许可，不是 OSI 认可的开源许可，被排除的主体以正文为准。图片素材、UE 资产和生成它们的家具脚本保留所有权利，不在授权范围内，见[素材版权](docs/provenance.md)。`rooms/` 里的房间、`worlds/` 里的世界和 `characters/` 里的人物是例外，采用 CC BY 4.0，见[房间](rooms/LICENSE)、[世界](worlds/LICENSE)和[人物](characters/LICENSE)的许可，作者写在各自的 `room.json`、`world.json` 或 `character.json` 里。正式世界 `worlds/anthromyth` 和人物 `lynn`、`lyra`、`thera` 不在此列，它们的文字和图片保留所有权利。第三方代码保留各自的许可，见[清单](docs/provenance.md)。
