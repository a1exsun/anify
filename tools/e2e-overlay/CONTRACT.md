# 集成契约，版本 1

本仓不含 UE 侧实现。仓外的独立测试场景已按本文接通四项参数，范围见 [README](README.md#真实-ue-验证范围)。本文说明要接什么，字段以 [src/protocol.js](src/protocol.js) 为准，两端都用它解析每条消息。

## 结构

| 位置 | 文件 | 职责 |
| --- | --- | --- |
| 宿主页 | [overlay.js](src/overlay.js)、[link.js](src/link.js) | 面板、握手、失联判断、排队和确认 |
| UE 画布所在页 | [game-port.js](src/game-port.js) | 核对来源、再次校验、限速、调用适配器 |
| UE 画布所在页 | 适配器，由接入方编写 | 与 C++ 交换数据 |
| UE | C++ 参数表，由接入方编写 | 按固定 ID 应用、回读、复位 |

UE 画布直接位于顶层页面时同样适用，此时 `gameWindow` 就是 `window`。

```js
// 宿主页
import {mountOverlay} from '@anify-open/e2e-overlay';
mountOverlay({gameWindow: iframe.contentWindow, gameOrigin: 'https://game.test.example', focusTarget: iframe});

// UE 页
import {connectGame} from '@anify-open/e2e-overlay/game';
const game = connectGame({origins: ['https://host.test.example'], build: 'development', source: 'ue', adapter});
```

宿主页需要 `viewport-fit=cover`，否则安全区为零。游戏若用键盘唤起面板，调用返回值的 `focus()`。同页挂载时，游戏在 `window` 捕获阶段注册的监听仍会先于面板收到事件，需自行忽略来自 `anify-e2e-overlay` 的事件。

## 握手与会话

1. 面板生成 128 位随机会话号，向指定窗口和精确源发送 `hello`，每秒一次，直到得到应答。
2. UE 页核对 `event.source` 是直接父窗口、`event.origin` 在 `origins` 内，再以该源为目标回复 `ready` 并转交端口。
3. 面板核对窗口、源和会话号。会话号不符则忽略；会话号正确但内容违约，或 `build` 不是 `development`、`test`，则显示「已拒绝」并停止。
4. 之后只使用该端口。连续 2 秒没有新的 UE 帧即为失联，面板关闭端口，用新会话重新握手，并以 UE 当前值为准。

`origins` 不接受通配符和 `null`。真实 UE 必须传 `source: 'ue'`，任何模拟源必须传 `'simulated'`。这是适配器的声明，协议无法证明它属实，联调时须核对。

## 消息

都带 `type: 'anify.e2e.<名称>'` 和 `v: 1`，多一个或少一个字段都会被拒绝。

| 名称 | 方向 | 字段 |
| --- | --- | --- |
| `hello` | 面板 → UE 页，window | `session` |
| `ready` | UE 页 → 面板，window | `session`、`source`、`build`、`params` |
| `set` | 面板 → UE 页，端口 | `seq`、`id`、`value` |
| `reset` | 面板 → UE 页，端口 | `seq`、`id`，`null` 表示全部 |
| `state` | UE 页 → 面板，端口 | `seq`、`error`、`values`；UE 自行变化时 `seq` 为 0 |
| `metrics` | UE 页 → 面板，端口 | `frame`、`frameMs` |

- 面板同一时刻只有一条命令在途，相邻发送至少间隔 100 毫秒，拖动时只保留每个参数的最新值。UE 页另限每秒 20 条。
- 3 秒没有回读标为「未确认」。`error` 只能是 `invalid`、`rate`、`busy`、`failed`。
- 没有控制台命令、脚本、路径或任意属性接口。新增参数必须改 `CATALOG` 和 C++ 表；测试构建增加模型见下节。

## 增加测试模型

框架内置的模型只有 `default`。测试构建要切换更多模型时，两端各自把名单放进单独的文件，只由 `anify-e2e` 条件引入：

```js
// e2e-models.js，只进测试构建。名称: 面板上的文字
export default {'model-b': '测试模型乙'};

// no-models.js，普通构建得到这一份
export default {};
```

```json
"imports": {"#e2e-models": {"anify-e2e": "./e2e-models.js", "default": "./no-models.js"}}
```

```js
import models from '#e2e-models';
mountOverlay({..., models});            // 宿主页
connectGame({..., models});             // UE 页，适配器再把名称换成 C++ 表中的序号
```

`imports` 写在使用方自己的 `package.json`，完整示例见 [test/consumer](test/consumer)。**不要把名单直接写进页面代码**：普通构建虽然没有面板，名称和文字仍会留在产物里。发布前把名单文件交给产物检查，任何一个名称或文字残留都会报错：

```bash
node scripts/check-package.mjs <普通包目录> <名单文件>
```

名单必须交：缺失或损坏时检查报错；`{}` 表示还没有测试模型，此时只查面板本身，输出会写明查了几个模型。本仓网页的接线已就绪：名单只写在 `samples/verification-page/src/e2e-models.ts`，网页代码用 `import models from '#e2e-models'` 取得，`node --run build` 用同一个文件检查产物。名称按完整单词查找，文字按原文查找，所以两者都要专用，不能与普通游戏的模型名或文案相同。

- 名单是写死在上述文件里的常量，不得来自网址、存储、消息或用户输入。启动时复制一次，之后不能增减。
- 名称只能用小写字母、数字和连字符，最长 32 个字符。它不是资源路径，C++ 只接受表内序号，并须再次检查。
- 两端名单互不传递。UE 声明宿主名单以外的模型时，整个会话被拒绝；回读这样的模型时，该次回读被忽略，等待确认的行显示「未确认」。
- 宿主名单多出的模型显示为不可选。

## 适配器

```ts
interface Adapter {
  describe(): Promise<Param[]>;              // 只列出真正接通的参数，其余在面板中自动禁用
  apply(id, value): Promise<Values>;         // UE 应用后，返回从 UE 读回的值
  reset(id | null): Promise<Values>;
}
type Param = {id, value, initial} & ({min, max} | {options} | {});  // 范围、选项、开关
```

- `apply` 必须返回真实回读，不能回显请求值。返回受影响的全部参数，例如切换画质也会改变渲染比例。
- `initial` 在进程内首次覆盖之前记录一次，重连不得更新。CVar 复位应撤销自己的覆盖，而不是写回一个相同的数。
- 适配器要自带超时并拒绝 Promise。UE 不应答时，在它结束之前其他命令都会得到 `busy`。
- `min`、`max` 按设备收窄。手机渲染比例通常不应超过 100%。
- 覆盖只在内存中生效，不写入 `GameUserSettings` 或存档。

## 帧数据

每 250 毫秒左右调用一次 `game.metrics(frame, frameMs)`。

- `frame` 取 `GFrameCounter`，`frameMs` 是上次上报以来每帧的真实耗时，最多 240 个。
- 耗时用 `FPlatformTime::Seconds()` 在 `FCoreDelegates::OnEndFrame` 间相减。不要用 `DeltaSeconds`，它可能被钳制或固定。
- 禁止使用浏览器 `requestAnimationFrame` 间隔。那是浏览器节奏，不是 UE 帧。
- 帧号不前进的上报会被丢弃，因此 UE 卡死时面板显示失联，不会停在旧帧率上。

## 参数与 UE 对应

右列是建议的接入点。独立测试场景只接通了 `light.keyScale`、`shader.hairSpecScale`、`model.character` 和 `run.maxFps`，其余尚未接过。没有接通的参数不要声明。

| ID | 范围 | 建议接入点 |
| --- | --- | --- |
| `light.exposure` | -2 到 2 EV | 后期 `AutoExposureBias`，需确认当前曝光模式下生效 |
| `light.keyScale` | 0 到 2，倍率 | 角色材质的主光颜色 |
| `light.ambientScale` | 0 到 2，倍率 | 角色材质的环境光颜色 |
| `light.bloom` | 0 到 2 | 后期 `BloomIntensity` |
| `shader.keyCameraBlend` | 0 到 1 | 主光方向跟随镜头的比例 |
| `shader.shadowTintScale` | 0.5 到 1.5，倍率 | 角色材质的阴影颜色 |
| `shader.hairSpecScale` | 0 到 1.5，倍率 | 头发材质的高光强度 |
| `model.character` | `default`，测试构建可另列 | 角色定义，运行时能切换后再声明 |
| `model.contactShadow` | 开关 | 脚底接触阴影的可见性 |
| `run.quality` | 0 到 2 | 项目画质预设，通常会同时改变渲染比例 |
| `run.maxFps` | 0、30、60、120 | `t.MaxFPS`，0 为不限 |
| `run.screenPercent` | 50 到 200 | `r.ScreenPercentage`，按设备收窄 |

## 倍率与移动

游戏常随角色位置重算基础光照。带「倍率」的参数必须满足：

```text
输出 = 基础值(当前位置) × 倍率      每次重算基础值时一并计算
回读 = 实际输出 ÷ 基础值            不能回显请求值
```

- **不累积**：不得在上一次输出上再乘。多次移动、重复设置同一倍率，结果不变。
- **不丢失**：不得只在设置时写一次，否则下一次重算会覆盖它。
- **复位**：倍率回到 1，输出等于当前位置的基础值，而不是首次连接时的光照。
- 颜色按分量相乘，保留透明度。基础值为 0 时无法反算，改为比较输出是否为 0，并回读已保存的倍率。
- 非倍率参数若也会被游戏重算，例如主光随镜头和接触阴影，覆盖值要在重算之后生效。

[demo/light.js](demo/light.js) 是参考实现。[test/light.test.mjs](test/light.test.mjs) 验证上述规则，并确认累积、只写一次、回显请求三种错误实现都会失败。真实 UE 需要用自己的自动化测试重做同一组检查。

## 构建隔离

三层都需要：

1. 网页构建只在开发、测试配置里加入 `anify-e2e` 条件。
2. UE 页的适配器文件不放进普通包。C++ 整段置于 `#if !UE_BUILD_SHIPPING && ANIFY_E2E`，该宏由测试 Target 显式定义，默认为 0。`connectGame` 的 `build` 由 Target 决定，不从网页读取。
3. C++ 与页面的挂接点统一命名为 `anifyE2E`，普通包发布前必须通过 `scripts/check-package.mjs`；用了测试模型时一并交上名单文件。

## Wasm 接线建议

若 UE 游戏线程在 worker，而页面在浏览器主线程，可用一块共享内存作信箱：页面写入参数表序号、数值和请求号，UE 在 Tick 中应用并写回请求号与回读值，适配器据此完成 Promise。C++ 必须再次检查序号和范围。

## 联调验收

1. 与 `stat unit` 或 Unreal Insights 对照帧率和帧时间，并比较面板开、关时的差异。
2. 逐项确认画面变化、回读，以及单项与全部复位。在光照不同的区域间往返，确认倍率不累积、不丢失。
3. 暂停、切后台、GPU 设备丢失和重载时显示失联，恢复后数值与 UE 一致。
4. 非白名单宿主、错误会话、越界值和未知 ID 均无效果。
5. iPhone 真机竖屏下，面板不进入安全区，摇杆与视角触控不受影响。
6. 普通包通过产物检查，且无法唤起面板。
