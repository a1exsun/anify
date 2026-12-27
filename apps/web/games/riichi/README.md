# 立直麻将（games/riichi）

一人对三名电脑的四人日式立直麻将，完整东风战。在公寓桌子上玩的版本是 [`riichi-3d`](../riichi-3d)，规则、电脑和提示都用这里的源码。独立的包，不属于仓库根部的构建，产物是可直接打开、也可嵌入沙箱 iframe 的静态 ZIP。

## 命令

先在仓库根目录安装依赖，再在本目录运行。

```sh
node --run test      # 规则、牌谱、多局自动对局
node --run build     # dist/package/ 与 dist/riichi-1.0.1.zip，打印 SHA256
node --run test:e2e  # 要先运行 build；从 ZIP 内的字节提供页面，截图写入 evidence/
```

浏览器测试需要本仓 Playwright 版本对应的 Chromium。ZIP 不压缩、时间戳固定，同一份源码得到相同字节。

## 结构

| 文件 | 职责 |
| --- | --- |
| `src/engine.ts` | 无计时器的单步状态机、种子牌山、牌谱与重放、每个座位的可见信息和合法选项 |
| `src/ai.ts` | 电脑决策，只读自己座位收到的消息 |
| `src/pacer.ts` | 全游戏唯一的计时器；暂停后保留待办，恢复时重新等满间隔 |
| `src/match.ts`、`src/hand.ts` | 一场对局的进行、选项、报牌和结算文字，不含界面；`riichi-3d` 也用这些 |
| `src/bridge.ts` | 宿主消息 |
| `src/main.ts`、`src/view.ts`、`src/tiles.ts`、`src/sound.ts` | 界面、原创 SVG 牌面、合成音效 |
| `src/rules.ts` | 游戏内规则页；`test/rules-text.test.ts` 保证与引擎配置一致 |

规则底座是 `@kobalab/majiang-core` 1.4.1（MIT，Satoshi Kobayashi），许可全文在 `game.js` 开头。和牌与点数由它计算，具体规则见游戏内「规则」。

## 宿主协议

嵌入时（`window.parent !== window`）：

1. 游戏向 `parent` 发一次 `{type:"anify.game.ready",v:1}`，附带 `port2`。
2. 宿主经端口发 `{type:"anify.game.start",v:1}`，游戏显示开始页。重复或格式不符的消息被忽略，窗口上的同名消息也不算。
3. 玩家按「返回探索」时，游戏只发 `{type:"anify.game.exit",v:1}` 请求，保留牌局和端口。
4. 宿主可发 `{type:"anify.game.pause",v:1}` 与 `{type:"anify.game.resume",v:1}`，均幂等、无应答。宿主确认退出时直接移除 iframe。

`document.hidden` 与宿主暂停是两个独立原因，都解除才继续。期间电脑、回放、动画、声音和玩家输入全部停住。宿主负责顶部安全区，嵌入时游戏不再内缩顶部。

## 牌谱

`Table.record()` 返回版本、规则、每局牌山、初始点数、行动与结果，只含已结束的牌局。种子在终局后才出现，因为它能推出之后的牌山。`replayRound()` 用记录的牌山和行动重跑引擎，与记录结果不符就报错。内存中最多保留最近 40 局。

`index.html?seed=任意文字` 固定整场牌山与首庄，供测试复现。
