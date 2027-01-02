# 嵌入网页

网页宿主把 Solace 放进 iframe，向它提供可打开的点位。玩家在公寓里走到真实陈设前触发，宿主打开对应内容，场景暂停等待。独立打开时没有入口，也没有桥。

消息契约是版本 1，字段和校验见 [scene-bridge.js](../Build/Wasm/Template/scene-bridge.js)，网站的宿主实现见 [bridge.ts](../../web/src/explore-ue/bridge.ts)，最小的宿主实现见 [scene_e2e.py](../Tools/Solace/scene_e2e.py)。

## 谁画界面

盖在场景上的界面全部由宿主画：移动和视角控件、动作按钮、互动提示、设置、游戏和房间的列表。场景只画 3D 画面、远处入口的标牌、牌桌上的名牌和按钮，以及左上角的帧率。

## 两层分工

| 位置 | 职责 |
| --- | --- |
| [scene-bridge.js](../Build/Wasm/Template/scene-bridge.js) | 核对父源、交出唯一端口、校验每条消息、静音、捕获和释放鼠标、释放触点、上报 `playable` 与 `failed`、禁止自行重载，把宿主控件的操作写进信箱，提示有变化时才上报 |
| [wasm-gate.js](../Build/Wasm/Template/wasm-gate.js) | 只有在 iframe 内才加载桥。内嵌竖屏不显示横屏提示，iPhone 内嵌不要求主屏安装。内嵌时隐藏场景页自己的加载步骤、标题、进度条和声音提示，由宿主显示；直接打开场景页时照常显示 |
| [SceneBridge](../Source/AnifyUE/Apartment/SceneBridge.cpp) | 与页面共用的信箱，安全落点表 |
| [SceneEntrance](../Source/AnifyUE/Apartment/SceneEntrance.cpp) | 空间入口：距离、朝向、所在一侧、标牌 |
| [AnifyApartmentPlayerController](../Source/AnifyUE/Apartment/AnifyApartmentPlayerController.cpp) | 键鼠、手柄和宿主控件走同一套操作，找出当前能用的东西，暂停和恢复 |
| [SceneChair](../Source/AnifyUE/Apartment/SceneChair.cpp) | 书房电脑前坐下和起身的镜头 |

## 入口与落点

| 内容 | 陈设 | 操作 |
| --- | --- | --- |
| `adventure:worlds` | 走廊墙上的月夜大画。从出生点向右转约 90 度 | 提示「进入画中」，直接打开 |
| `game:<ID>` | 客厅南墙电车模型下的陈列柜。从出生点向左转约 80 度，前行约一米 | 一款时提示「开始游戏」直接打开，多款时发 `list`，由宿主列出 |
| `room:<编号>`，试玩草稿是 `room:draft:<编号>` | 琴房南墙的门。从出生点出走廊右转，约四米 | 一间时提示「进入房间」，多间时发 `list`，由宿主列出。见下节 |
| `room:new`，种类是 `create` | 餐厅进门右手边的工作台，台上有一个小房间模型。从出生点向南，进门就到 | 提示就是点位的标题，直接打开网页的场景创作页，公寓随之关闭，不会收到房间 |

没有对应点位时，入口没有标牌、提示，也不能触发。入口成为当前提示时，它的标牌隐藏。

落点 ID：`solace:home`、`solace:painting`、`solace:cabinet`、`solace:bench`、`solace:rooms`、`solace:gallery`、`solace:entry`、`solace:lobby`、`solace:park`。玩家在地面走到 1.2 米内即上报。宿主带回的 ID 不在表内或该处被占用时，留在原出生点。`room:` 开头的 ID 一律落在 `solace:rooms`，因为房间的模型要重新下载。

## 房间

房间是一个 glb 加出生点，运行时加载，不用重新打包，格式见 [room.ts](../../../packages/module-contract/src/room.ts)。

1. 玩家用门，场景发 `activate`，门上的提示变成「正在打开…」。玩家专门为某一间而来时，宿主可以发 `anify.scene.open`，字段只有 `pointId`，效果和玩家在门上点了那一间一样。那一间不在列表里、正在等另一间、玩家已在房间里或牌桌上时，场景不理会。场景暂停时，恢复后再处理。宿主不暂停场景，下载 glb 后发 `anify.scene.room`，字段是 `pointId`、`spawn`、`noCollision` 和 `model`。`model` 是 ArrayBuffer，用 transfer 交出；下载失败时是 `null`。
2. 页面把字节数写进信箱，引擎下一帧分配内存，再由 `take` 把字节拷进去。
3. [RoomGlb](../Source/AnifyUE/Apartment/RoomGlb.cpp) 把文件当作不可信内容解析，每个偏移先查范围，上限与 `checkRoom` 相同。[SceneRoom](../Source/AnifyUE/Apartment/SceneRoom.cpp) 在城市下方 2 公里处建出房间。
4. 玩家和公寓里的角色一起过去，场景上报 `anchor`，值就是 `pointId`。文件被拒绝、没有地方站或下载失败时，玩家留在门前，提示「房间没能打开，再试一次」。连续选了几间时只认最后一间。场景暂停期间送到的房间，恢复后再进。玩家已经离开公寓时不再拉进房间。
5. 出生点背后有一扇同样的门，宿主也可以发 `exit`。离开时释放房间的网格和贴图，公寓一直保留。

碰撞是每个节点一个盒子。盒子把出生点包在里面的节点不挡人，例如把四面墙做成一个节点；这时只有房间的外沿挡人。

桌面版没有宿主，用控制台命令 `Anify.Room <文件夹>` 进入一个放着 `room.json` 和 `room.glb` 的文件夹，不带参数就回公寓。

## 桌子

坐下来玩的牌、棋和骰子共用一张桌子。场景不知道任何规则，只负责摆放、移动、镜头、点选和对家。规则在网页的小游戏里，加一个游戏不用重新打包。

| 方向 | 消息 | 内容 |
| --- | --- | --- |
| 宿主 → 场景 | `stage` | `pointId`（必须是列表里的 `game:`）、`model`（ArrayBuffer）、`seats`：0 到 3 个 `{name}`，顺序是右、对面、左；只有一个时坐对面 |
| 宿主 → 场景 | `show` | `ms`、`objects`、`seats`：整桌现在的样子，不是差别 |
| 宿主 → 场景 | `leave` | 收走桌子，玩家仍在原来的地方 |
| 场景 → 宿主 | `staged` | `ok`：桌子摆好了，或者模型不能用、点位不在列表里 |
| 场景 → 宿主 | `pick` | `id`：玩家点了最新的 `show` 里带 `touch` 的一个 |
| 场景 → 宿主 | `button` | `key`：`previous`、`next`、`press` 或 `away`，给宿主画的按钮用 |
| 场景 → 宿主 | `leave` | 玩家按了 `Esc`、手柄 B 或 Menu。宿主先问一句，再发回 `leave` |

这三种消息在暂停期间也会处理，所以宿主可以盖着场景等 `staged`，再发 `resume`。

`objects` 最多 300 个，分两种：

- 桌上的：`{id, piece, at: [x, y, z], turn?: [rx, ry, rz], scale?: 0.25 到 4, touch?: true}`。单位是米和度，每个数在 ±10 米内。桌面中心是原点，y 向上，玩家在 +z。`turn` 依次绕棋子自己的 z、x、y 轴转，所以 `[-90, 90, 0]` 是先放平，再转向右边的座位。
- 手里的：`{id, piece, hand: 0 到 13, raised?: true, touch?: true}`，固定在屏幕底部，两排各 7 个，棋子的 +z 面朝着玩家。

同一个 `id` 用 `ms`（0 到 10000）毫秒移到新的位置。比较 `id` 时不分大小写。字段多了、少了、类型不对或 `piece` 不在模型里，整条 `show` 作废，桌面保持原样。一张桌子上所有物件的面数合计不超过 30 万。名字、第二行和说的话分别截到 24、40、60 个字。

模型是一个 glb，读法和上限与房间相同。名为 `place` 的根节点和它下面的是布景与灯，其余每个根节点是一种棋子，最多 128 种，节点名就是 `piece`。棋子节点自己的平移会被忽略，任何一边薄于 0.01 厘米就拒绝。每种棋子的每个材质在桌上合成一次绘制，所以一副牌最好共用一张贴图和一个材质。

布景要给这些位置留空：

- 桌面大约 1 米见方，玩家的眼睛在 `(0, 1.15, 1.05)`。
- 对家在离中心 0.8 米处，头顶高出桌面 0.52 米。角色没有坐姿动作，站着放低到这个高度，脚由地面挡住，所以地面要不透明。
- 场景自己的灯在桌子正上方，天花板以下，最高 1.98 米。

操作：点一下选棋子，拖动或右摇杆转视角，转开后右上角出现「回正面」。键盘用左右键和回车，`R` 回正面。手柄用十字键和 `A`，按下右摇杆回正面。竖屏时场景把手牌放在最下面四分之一，「回正面」和名牌不会高过屏幕的 10%，上面留给宿主。

宿主画的按钮也用同一套键，焦点一直留在场景里。在棋子上按下键进到按钮，之后左右和选都变成 `button`；按上键或新的 `show` 里有能点的棋子时回到棋子，场景发 `away`。桌上没有能点的棋子时，左右和选直接是 `button`。暂停期间手柄的十字键和 `A` 仍然转过去，上等于 `previous`，下等于 `next`；键盘由宿主自己接。按住不放只有左右键会重复，每秒最多 20 条。

在房间里也能开桌子，离开时回到那个房间。坐在桌边时，之前点的房间到了就丢掉。

桌面版用控制台命令调试。`Anify.Stage <文件夹>` 读取 `stage.glb`、`stage.json`（只有 `seats`）和 `show.json`，不带参数就离开；`Anify.Show <文件>` 摆出另一条 `show`；选中的 `id` 写进日志。`python3 Tools/Solace/stage_sample.py <文件夹>` 生成一套带 136 张方块牌的样例，需要 Pillow。

## 信任

- 产物内的 `scene-hosts.json` 列出可信宿主源，仓库里是空表，此时任何页面嵌入都只得到独立运行的场景。没有 URL 参数可以改变它。
- 父源取自 `location.ancestorOrigins`，缺失时取 `document.referrer`，必须逐字相等。端口只以该源为目标发出一次，此后不监听任何 window 消息。
- 场景只收到点位 ID、种类、标题、房间和桌子的模型，以及桌上要显示的内容，不接触账号、令牌或存档。`activate` 只带 `pointId`，且必须在当前列表里。
- 部署时服务端还要发 `frame-ancestors`。宿主顶层文档必须跨源隔离，iframe 需要 `allow="cross-origin-isolated; autoplay; gamepad"`。

## 状态栏

iPhone 从主屏幕打开时，状态栏会盖住 iframe 的顶部，而 iframe 自己量到的安全区是 0。宿主在 `start` 之后发 `anify.scene.insets`，字段只有 `top`：被盖住的高度，CSS 像素，0 到 200。场景把它加到自己量到的上边距，上方的控件一起下移。高度变了就再发一次，暂停时也有效。目前只有 iPhone 会处理。

## 宿主的控件

都在 `start` 之后发，只有列出的字段。

| 消息 | 字段 | 作用 |
| --- | --- | --- |
| `move` | `x`、`y` | 摇杆，向右和向前，各 -1 到 1，长度不超过 1。一直有效到下一条，松手发两个 0。死区由宿主处理，场景按 65 毫秒平滑 |
| `look` | `x`、`y` | 向右和向上转的角度，单位是度，各在 ±360 内。引擎下一帧取走之前会累加，再乘灵敏度和反转，没有平滑 |
| `press` | `key`、`down` | `jump`、`sprint` 按住有效；`interact`、`crouch`、`gait` 只看按下 |
| `settings` | `settings` | `yaw`、`pitch`（0.2 到 3）、`fov`（65 到 105）、`invertX`、`invertY`、`walk`、`quality`（0、1、2）、`fps`（0、30、60、120）、`vsync`，一个都不能少 |
| `reset` | 无 | 回到起点，在房间里是回到房间的入口 |
| `exit` | 无 | 从房间回公寓 |
| `stand` | 无 | 从电脑前起身 |

- 暂停时、牌桌上和坐着时不理会 `move`、`look` 和 `press`。暂停会松开所有按住的控件，恢复后要重新按。
- `settings` 由宿主保存，场景不存。暂停时也有效。没收到之前用 [默认值](../Source/AnifyUE/Apartment/AnifyApartmentTypes.h)。`walk` 的值变了才改变走跑，玩家自己切换过的不会被别的设置改回去。
- `reset`、`exit` 和 `stand` 在暂停时先记下，恢复后执行，和 `resume` 谁先谁后都可以。
- 收到不为零的 `move` 或 `look`，场景就当作玩家在用触屏。

场景发给宿主：

| 消息 | 字段 | 含义 |
| --- | --- | --- |
| `device` | `device` | `keys`、`gamepad` 或 `touch`。`playable` 之后发一次，以后变了再发 |
| `prompt` | `text`、`x`、`y` | 现在能用什么，以及那件东西在画面里的位置，从左上角量起，0 到 1。东西在画面外时停在边上；在玩家背后，或者玩家就在轿厢里、没有按钮可指时，是中间偏下的 (0.5, 0.6)。没有东西可用、暂停、牌桌上和坐着时，`text` 是 `null`，位置是 0 |
| `list` | `kind` | 玩家用了陈列柜（`game`）或门（`room`），里面不止一个。宿主列出来让玩家选，选了房间发 `open`，选了游戏自己打开 |
| `menu` | 无 | 玩家按了 `Esc`、`Tab` 或手柄 Start，要打开设置 |
| `seated` | 无 | 坐下了，电脑屏幕铺满整个画面 |

没有牌桌的暂停里，手柄仍然归场景接收，用 `button` 转给宿主：十字键左和上是 `previous`，右和下是 `next`，`A` 是 `press`，`B` 和 Start 是 `back`。键盘由宿主自己接。

位置每帧由引擎写进共享内存，[scene-bridge.js](../Build/Wasm/Template/scene-bridge.js) 在 `requestAnimationFrame` 里读，变了才发，不会每帧阻塞引擎。

## 电脑前的椅子

列表里有游戏时，书房的椅子提示「坐下来玩」。用了以后镜头先坐下，约 0.9 秒，再推近到屏幕铺满画面，约 1.1 秒，任何宽高比都一样，然后发 `seated`。角色没有身体，所以只移动镜头，玩家还站在原来的地方。

`stand` 用 0.7 秒回到原来站的位置和朝向，坐到一半也可以。没有暂停时，玩家按 `Esc`、`F` 或手柄 `B` 也会起身。坐着时可以开牌桌，收走后回到屏幕的画面。

## 鼠标

场景要用鼠标转视角，但浏览器只在玩家点击画面或按键之后才交出鼠标，在宿主页面上的点击不算。内嵌时由场景页自己处理，宿主不用发消息：

- 场景需要鼠标却没有捕获时，盖一层半透明提示，按宿主给的语言显示。这时键盘和鼠标都传不到引擎，触点、手柄和浏览器自己的快捷键照常。
- 点击画面，或按 `W A S D`、方向键，就捕获。按着不放的移动键会接着走。玩家按 `Esc` 离开后，Chrome 约 1.3 秒内不肯再给，这时提示留着，再按一次或再点一次就好。
- 可玩之前、宿主暂停时、牌桌上、坐在电脑前时、按住 `Left Alt` 时、用触屏或手柄时都没有提示。鼠标会自己回来时（松开 `Left Alt`、暂停结束），等 0.3 秒还没回来才显示。
- 按住 `Left Alt` 放出鼠标，可以点宿主的按钮。点了以后焦点在宿主，场景收不到松开，所以当作已经松开，显示提示，也不会把鼠标抢回来。

宿主盖住场景的内容关闭后，要让 iframe 重新得到焦点（`frame.focus()`），鼠标才会自己回来，移动键也才有用。Safari 不认脚本给的焦点，玩家要先点一下画面。没有指针锁的浏览器不显示提示。

## 语言

宿主在 `start` 之后发 `anify.scene.language`，字段只有 `language`，值是 `zh` 或 `en`。没收到之前是中文。随时可以再发，屏幕上的文字和提示立即改变。点位标题由宿主给，场景不翻译。

代码里写中文，英文在 [SceneText.cpp](../Source/AnifyUE/Apartment/SceneText.cpp) 的对照表里。加一条新文字时两边一起加，`node --run test` 会查出漏掉的。

## 声音

内嵌时场景默认没有声音，琴键地板和钟都不响。宿主发 `anify.scene.sound`，字段只有 `on`：`true` 放开，`false` 再关上。网站按玩家的声音开关发。暂停时一律静音，恢复后按最后一次的 `on`。直接打开场景页时没有这个开关。

## 失败与重试

场景在 iframe 内从不自行重载，上报 `failed` 后会话结束。需要玩家在宿主里重试，宿主新建 iframe 并重新握手。

| 情况 | code | 重试后 |
| --- | --- | --- |
| 延迟渲染的管线创建失败 | `load` | 本标签页改走前向渲染 |
| GPU 设备丢失 | `gpu-lost` | 原先是延迟渲染时改走前向渲染 |
| 浏览器、GPU 或设备不满足要求，含前向渲染的关键管线失败 | `unsupported` | 重试无效，宿主应说明原因并提供返回 |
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
node --run test
"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" /Game/Solace/Lvl_Solace -game -nullrhi \
  -unattended -nop4 -nosplash -ExecCmds="Automation RunTests Anify.Apartment.SceneBridge; Quit"
# 服务需另外允许各场景所用的宿主端口，例如 19179 到 19181、19183 到 19189。guard 使用未列入的端口。
python Tools/Solace/scene_e2e.py painting <输出目录> --host-port 19179
python Tools/Solace/scene_e2e.py cabinet <输出目录> --host-port 19180
python Tools/Solace/scene_e2e.py room <输出目录> --host-port 19183
python Tools/Solace/stage_sample.py <样例目录>
python Tools/Solace/scene_e2e.py table <输出目录> --host-port 19184 --table <样例目录>
python Tools/Solace/scene_e2e.py create <输出目录> --host-port 19189
python Tools/Solace/scene_e2e.py chair <输出目录> --host-port 19187 --table <样例目录>
python Tools/Solace/scene_e2e.py chair <输出目录> --host-port 19188 --table <样例目录> --size 1440x900
python Tools/Solace/scene_e2e.py desktop <输出目录> --host-port 19181
python Tools/Solace/scene_e2e.py capture <输出目录> --host-port 19185
python Tools/Solace/scene_e2e.py pointer <输出目录> --host-port 19186 --table <样例目录>
python Tools/Solace/scene_e2e.py guard <输出目录> --host-port 19182
```

浏览器验收用宿主消息、真实触点、键盘和鼠标，测试宿主自带契约的最小实现。手柄和指针锁由测试模拟：真的指针锁会抢走这台电脑正在用的鼠标，没有窗口的浏览器也一样。模拟没装上时测试立即停止。自动化结果以日志里的 `Result=` 为准，进程退出码不可靠。

