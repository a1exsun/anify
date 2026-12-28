# Anify UE

用 Unreal Engine 5.9 驱动的场景框架：第一人称漫步、人物动作、场景交互、桌面与网页（Wasm + WebGPU）构建。默认关卡 `/Game/Solace/Lvl_Solace` 是一套公寓和窗外的港城，里面站着一个占位角色。

角色和场景都以 Sample 的形式接入：

- [换角色](Docs/Characters.md)：准备一份角色定义资产，不改框架代码。
- [重建公寓](Docs/SolaceScene.md)：几何、贴图和关卡都由仓库里的脚本生成。
- [素材来源](Docs/Assets.md)：每类素材出自哪里。
- [嵌入网页](Docs/SolaceBridge.md)：宿主页面怎样打开场景里的内容。

## 从零开始（macOS）

需要的软件：

| 软件 | 说明 |
| --- | --- |
| Unreal Engine 5.9 | 从 Epic Games Launcher 安装，约占 50 GB |
| Xcode | 首次打开后接受许可，再运行 `xcodebuild -downloadComponent MetalToolchain`。缺少 Metal 工具链时编辑器一启动就会退出 |
| Git LFS | `.uasset`、`.umap`、`.blend` 和模型贴图由它托管 |

大文件默认不下载，普通克隆只得到指针文件。做 UE 开发时在仓库根目录运行一次，约 415 MB：

```bash
brew install git-lfs
git lfs install --local --skip-smudge --skip-repo
git config lfs.fetchexclude none
git lfs pull
```

以后每次更新代码后再运行 `git lfs pull`。提交 UE 资产前先运行仓库 README 里的 `git config core.hooksPath .githooks`，推送时会由钩子上传大文件。

下面的命令都在 `apps/ue` 里运行。

```bash
export UE_ROOT="/path/to/UE_5.9"

# 编译编辑器目标。机器要同时干别的活时用 -MaxParallelActions 限制并行数
"$UE_ROOT/Engine/Build/BatchFiles/Mac/Build.sh" AnifyUEEditor Mac Development \
  -Project="$PWD/AnifyUE.uproject" -MaxParallelActions=8

# 打开默认关卡
open "$UE_ROOT/Engine/Binaries/Mac/UnrealEditor.app" --args "$PWD/AnifyUE.uproject"
```

在编辑器里点 Play 即可进入。也可以直接运行：

```bash
"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor" "$PWD/AnifyUE.uproject" \
  /Game/Solace/Lvl_Solace -game -windowed -ResX=1600 -ResY=900
```

首次打开要编译着色器，会慢一些。

## 测试

网页桥、托管程序和发布命令的测试不需要引擎，由 Verify 工作流运行：

```bash
node --run check && node --run test
```

UE 的编译和自动化测试只在本机运行，GitHub 的公共机器装不下引擎。改了 `Source`、`Config` 或 `Content` 就要跑：

```bash
"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" /Game/Solace/Lvl_Solace -game -nullrhi \
  -unattended -nosplash -ExecCmds="Automation RunTests Anify.Character+Anify.Apartment; Quit"
```

以日志里的 `Result=` 为准，进程退出码不可靠。`Anify.Apartment.Touch` 需要真实窗口，去掉 `-nullrhi` 再跑。`Anify.Meridian` 会按正常步速走完整座城，比较久。

## 网页版

另外需要 Emscripten 6.0.10（版本必须与引擎的 `Engine/Platforms/Wasm/Config/Wasm_SDK.json` 一致）和 Python 3.8 以上。

```bash
emsdk install 6.0.10 && emsdk activate 6.0.10
export WASM_EMSDK_ROOT="/path/to/emsdk"
"$UE_ROOT/Engine/Build/BatchFiles/RunUAT.sh" Turnkey -command=VerifySdk -platform=Wasm

node host/release.ts pack      # 打 Shipping 包到 Saved/WebExport，再检查产物
```

在仓库根目录运行 `node --run dev`，登录后打开探索页，就能在网站里看到 `Saved/WebExport/Wasm` 里的包。没有打过包时显示一个写明“替代画面”的简单页面，网站给出的挂画和小游戏入口都能从里面触发，所以不装 UE 也能开发网站。换了包要重新运行这条命令。两种情况都经过下面发布用的同一个 Worker，登录和会话也一样，见 [local.ts](host/local.ts)。

本机的场景页每秒向网站报告引擎实际画出的帧数和最长的一次停顿（[frames.js](../../tools/local/scene/frames.js)）。这段代码由本机服务加进页面，包和线上场景里都没有。

只看场景、不经过网站时运行 `sh Saved/WebExport/play-anifyue.sh`，局域网设备试玩运行 `./Tools/serve_web_lan.sh`。

## 发布到 Preview

探索页的场景由 [host](host/scene.ts) 提供。它是一个 Cloudflare Worker：核对登录，发一个 15 分钟的会话，再从 R2 桶读网页包。[release.json](host/release.json) 记录正在使用的版本号、打包所用源码的 Git 哈希，以及包里每个文件的大小和 SHA-256。

```bash
export CLOUDFLARE_ACCOUNT_ID=<账号编号>    # 登录的账号不止一个时
node --run release                        # 打包、更新 release.json、上传到 R2 里以版本号命名的新目录，再逐个读回核对
```

版本号由文件内容算出，已有目录不会被改写成别的内容。上传后有文件缺失或不一致，命令会报错退出，这时不要提交。核对通过后提交新的 `release.json`，它进入 `preview` 分支后，[deploy-ue.yml](../../.github/workflows/deploy-ue.yml) 只发布这个 Worker，不再检查 R2。

`Source`、`Content`、`Config`、`Build` 和 `AnifyUE.uproject` 要先提交再打包，否则写 `release.json` 时会报错。改了它们却没有重新打包，进入 `preview` 后部署会失败，并说明是哪一项比线上的包新。`dev` 上不检查。想先看一下，运行 `node host/release.ts check`。

Worker 用密钥 `SESSION_KEY` 给会话签名。没有它，场景的会话接口返回 503。它只需设置一次，以后的发布会保留它；更换后，已发出的会话立即失效：

```bash
openssl rand -base64 32 | node_modules/.bin/wrangler secret put SESSION_KEY --config host/wrangler.jsonc --env preview
```

玩家的浏览器会留下引擎的大文件，由 [sw.js](Build/Wasm/Template/sw.js) 保管，它顶替引擎自带的同名文件。打包时按内容把这些文件切成约 300 KB 的块，列在 `parts.json` 里。再次打开时只核对，换包后只下载变了的块，不在新清单里的内容自动删除。`.wasm` 不切块，C++ 有改动就整个重下。每次打开都由 Worker 核对登录，页面和 `parts.json` 从不留在这个缓存里。

要回退，把 `release.json` 和它的源码一起恢复成之前的版本，确认 R2 里的旧目录完整，再提交并发布一次：

```bash
git restore --source=<旧提交> -- host/release.json AnifyUE.uproject Build Config Content Source
node host/release.ts verify
```

## 操作说明与场景交互

角色控制器按最近使用的设备切换键鼠、手柄或触屏界面。移动浏览器的主指针为触屏时会直接显示触屏控件。

| 功能 | 键盘鼠标 | 手柄 | 触屏 |
| --- | --- | --- | --- |
| 移动 | `W A S D` / 方向键 | 左摇杆 | 左下虚拟摇杆 |
| 旋转视角 | 鼠标移动 | 右摇杆 | 右下虚拟摇杆 |
| 冲刺 | `Left Shift` / 鼠标右键 | `RB` / 按下左摇杆 (`L3`) | 按住「冲刺」 |
| 切换走 / 跑 | `Left Ctrl` / `Caps Lock` | 十字键 `左` | 点按「走／跑」 |
| 蹲伏 | `C` | 按下右摇杆 (`R3`) | 点按「蹲伏」 |
| 跳跃 | `Space` | `A`（下键） | 「跳跃」 |
| 捕获鼠标（网站里） | 点击画面，或按移动键 | 不需要 | 不需要 |
| 自由指针（按住） | `Left Alt`，松开后重新捕获 | — | — |
| 打开设置与控制菜单 | `Esc` / `Tab` | `Menu / Start`（右功能键） | 「设置」 |

在网站里，场景没有捕获鼠标时盖一层提示，键盘和鼠标都不起作用，规则见[嵌入网页](Docs/SolaceBridge.md#鼠标)。

触屏可同时移动、转视角并按住动作按钮。Slate 按触点分发手势，键鼠和手柄由 Enhanced Input 映射，三种设备经同一个公寓控制器操作角色与镜头。视角摇杆沿用现有的灵敏度和反转设置。
