# 嵌入网页

网页宿主把 Solace 放进 iframe，向它提供可打开的点位。玩家在公寓里走到真实陈设前触发，宿主打开对应内容，场景暂停等待。独立打开时没有入口，也没有桥。

消息契约是版本 1，字段和校验见 [scene-bridge.js](../Build/Wasm/Template/scene-bridge.js)，最小的宿主实现见 [scene_e2e.py](../Tools/Solace/scene_e2e.py)。

## 两层分工

| 位置 | 职责 |
| --- | --- |
| [scene-bridge.js](../Build/Wasm/Template/scene-bridge.js) | 核对父源、交出唯一端口、校验每条消息、静音、释放指针锁和触点、上报 `playable` 与 `failed`、禁止自行重载 |
| [wasm-gate.js](../Build/Wasm/Template/wasm-gate.js) | 只有在 iframe 内才加载桥。内嵌竖屏不显示横屏提示，iPhone 内嵌不要求主屏安装。内嵌时隐藏场景页自己的加载步骤、标题、进度条和声音提示，由宿主显示；直接打开场景页时照常显示 |
| [SceneBridge](../Source/AnifyUE/Apartment/SceneBridge.cpp) | 与页面共用的信箱，安全落点表 |
| [SceneEntrance](../Source/AnifyUE/Apartment/SceneEntrance.cpp) | 空间入口：距离、朝向、所在一侧、标牌 |
| [AnifyApartmentPlayerController](../Source/AnifyUE/Apartment/AnifyApartmentPlayerController.cpp) | 沿用原交互提示与 F、手柄 B、触屏按钮，暂停和恢复 |

## 入口与落点

| 内容 | 陈设 | 操作 |
| --- | --- | --- |
| `adventure:worlds` | 走廊墙上的月夜大画。从出生点向右转约 90 度 | 提示「进入画中」，直接打开 |
| `game:<ID>` | 客厅南墙电车模型下的陈列柜。从出生点向左转约 80 度，前行约一米 | 一款时提示「开始游戏」直接打开，多款时先出「游戏柜」菜单 |

两处都是关卡里原有的陈设，没有改动关卡资产。没有对应点位时，入口没有标牌、提示，也不能触发。

落点 ID：`solace:home`、`solace:painting`、`solace:cabinet`、`solace:gallery`、`solace:entry`、`solace:lobby`、`solace:park`。玩家在地面走到 1.2 米内即上报。宿主带回的 ID 不在表内或该处被占用时，留在原出生点。

## 信任

- 产物内的 `scene-hosts.json` 列出可信宿主源，仓库里是空表，此时任何页面嵌入都只得到独立运行的场景。没有 URL 参数可以改变它。
- 父源取自 `location.ancestorOrigins`，缺失时取 `document.referrer`，必须逐字相等。端口只以该源为目标发出一次，此后不监听任何 window 消息。
- 场景只收到点位 ID、种类和标题，不接触账号、令牌或存档。`activate` 只带 `pointId`，且必须在当前列表里。
- 部署时服务端还要发 `frame-ancestors`。宿主顶层文档必须跨源隔离，iframe 需要 `allow="cross-origin-isolated; autoplay; gamepad"`。

## 触屏操作区域

场景的触屏按钮画在画面里，宿主自己的按钮要避开下面这些区域。数值是 CSS 像素，横向和纵向都从最近的屏幕边量起，按 iframe 占满屏幕、没有安全区计算。有安全区时，上下两侧的控件会再向内移同样的距离。暂停时这些控件会隐藏。

| 控件 | 320 宽：位置 | 320 宽：大小（宽×高） | 390 宽：位置 | 390 宽：大小（宽×高） |
|---|---|---|---|---|
| 移动摇杆（左下） | 左 15，下 13 | 53×53 | 左 23，下 19 | 79×79 |
| 视角摇杆（右下） | 右 15，下 13 | 53×53 | 右 23，下 19 | 79×79 |
| 冲刺、跳跃（右下第一排） | 右 7，下 76 | 72×26 | 右 10，下 113 | 107×39 |
| 走／跑、蹲伏（第二排） | 右 7，下 106 | 62×23 | 右 10，下 158 | 92×34 |
| 互动提示（第三排，靠近物件时出现） | 右 7，下 132 | 高 23，最宽 132 | 右 10，下 197 | 高 34，最宽 196 |
| 设置（右上） | 右 7，上 6 | 26×23 | 右 10，上 8 | 38×34 |
| 帧率（左上，只显示不可点） | 左 5，上 5 | 约 24×10 | 左 8，上 8 | 约 35×14 |

摇杆的可按范围比图案大一圈：以图案中心为圆心，320 宽时半径 34，390 宽时半径 51。宿主需要空出的整块区域如下：

| 屏幕角 | 320 宽（宽×高） | 390 宽（宽×高） |
|---|---|---|
| 左下 | 76×73 | 113×109 |
| 右下 | 139×156 | 206×231 |
| 右上 | 33×29 | 48×42 |

其他宽度可以换算：控件的大小和边距都与画面短边的平方成正比，短边为 `s` 时，用 390 宽的数值乘以 `(s ÷ 390)²`。这是触屏画布每个 CSS 像素对应 2 个画布像素时的结果。改动 [触屏控件](../Source/AnifyUE/Apartment/UI/SAnifyApartmentTouchWidget.cpp) 的尺寸后，要重新截图测量并更新这里。

## 失败与重试

场景在 iframe 内从不自行重载，上报 `failed` 后会话结束。需要玩家在宿主里重试，宿主新建 iframe 并重新握手。

| 情况 | code | 重试后 |
| --- | --- | --- |
| 延迟渲染的管线创建失败 | `load` | 本标签页改走前向渲染 |
| GPU 设备丢失 | `gpu-lost` | 原先是延迟渲染时改走前向渲染 |
| 浏览器、GPU 或设备不满足要求，含前向渲染的关键管线失败 | `unsupported` | 不会变好，宿主应换用标准场景 |
| 首帧前的其他错误 | `load` | 重新加载 |
| 可玩之后的其他错误 | `crashed` | 重新加载 |

## 本地运行

```bash
export UE_ROOT=/path/to/UE_5.9
python3 -B Tools/Solace/scene_server.py <导出目录>/Wasm --host-origin http://localhost:5178
```

服务只监听 127.0.0.1:19178，只接受回环地址的宿主源。白名单由这个进程应答，不写入产物，进程结束即失效。

## 复测

```bash
node --test Tools/Solace/scene_bridge.test.mjs Tools/Solace/frame_clock.test.mjs
"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" /Game/Solace/Lvl_Solace -game -nullrhi \
  -unattended -nop4 -nosplash -ExecCmds="Automation RunTests Anify.Apartment.SceneBridge; Quit"
# 服务需另外允许各场景所用的宿主端口，例如 19179 到 19181。guard 使用未列入的端口。
python Tools/Solace/scene_e2e.py painting <输出目录> --host-port 19179
python Tools/Solace/scene_e2e.py cabinet <输出目录> --host-port 19180
python Tools/Solace/scene_e2e.py desktop <输出目录> --host-port 19181
python Tools/Solace/scene_e2e.py guard <输出目录> --host-port 19182
```

浏览器验收只用真实触点、键盘和鼠标，测试宿主自带契约的最小实现。自动化结果以日志里的 `Result=` 为准，进程退出码不可靠。

