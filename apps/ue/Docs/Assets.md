# 素材来源

核对日期 2026-12-25。仓库里没有引擎自带的模板素材，也没有下载来的模型、图片、字体文件或录音。运行时会引用引擎自带的 `/Engine/BasicShapes`。

| 素材 | 来源 | 核对方式 |
| --- | --- | --- |
| 占位角色的网格、骨骼、动作、材质 | `Tools/Character/` | 从脚本重新生成并导入 |
| 家具模型 `Tools/Solace/Models/*/*.blend` | `Tools/Solace/studio/` 各同名目录 | 逐个打开，没有外部链接、字体或声音，内嵌图片都是下面这些贴图 |
| 34 张家具贴图和人字木地板 | `Tools/Solace/studio/` 的绘图脚本 | 全部重跑比对。31 张逐像素相同，其余 4 张只有细微差别，最大差 8/255。其中三张先要用 `flute.py`、`drum.py`、`ferry.py` 渲染出中间图，这次用的是当时留下的中间图 |
| 叠巾、被子、挂衣的布料定格 `*.npy` | `Tools/Solace/studio/{linen,tide,lagoon,atelier}` 的 Blender 布料解算 | 核对脚本，没有重算 |
| 窗外远近景 `Harbour`、`Depot` | 同名街区模型的离线渲染 | 核对脚本，没有重渲染 |
| 港城几何 | `Tools/Solace/harbour/` | 核对脚本，没有重建 |
| 40 张港城贴图 | `Tools/Solace/harbour/*_art.py` 等绘图脚本 | 全部重跑比对。39 张逐像素相同，`Folio` 最大差 14/255 |
| `Crown`、`Pilot`、`Nimbus`、`Shoreline` | `fenestra.py`、`pilot.py`、`weather.py`、`shoreline.py` | 核对脚本，没有重跑 |
| `Dapple`、`LanternLight`、`Rain`、`StreetEcho` | 从港城几何烘焙，`dapple.py`、`afterrain.py` | 核对脚本，没有重跑 |
| `Negatives.jpg` | 在这座港城里拍的 12 张画面，由 `photo_art.py` 拼成 | 逐格看过 |
| 公寓的白底、大理石、墙砖贴图 | `Tools/Solace/surfaces.py` | 重跑结果与原图相同 |
| 挂画、木皮、石英、地毯 | `prints.py`、`finishes.py` | 核对脚本，没有重跑 |
| 受光、遮蔽、反射贴图 | `daylight.py`、`occlusion.py`、`reflections.py`，由公寓几何烘焙 | 核对脚本，没有重跑 |
| 钟声和琴声 `SC_Lantern`、`SC_Harp` | `harbour/chord.py` 合成波形 | 核对脚本，没有重跑 |
| 钢琴上的曲谱 Under the Jetty | 由 `studio/nocturne/ferry.py` 写出，`Jetty.mei` 和 `Jetty.mid` 是同一首 | 核对脚本，没有重排 |

## 只有数据的文件

`Tools/Solace/Models` 下的 `Atrium/Plaster_672_416.png`、`Bounce/Diffuse_32_32.png`、`Canopy/EastCeiling.png`、`Fresco/T_SolaceS9Fresco.png`、`Fresco/charts.json`、`Galley/charts.json` 是烘焙数据：公寓墙面和天花的灰度受光图，以及对应的坐标表，由 `daylight.py` 读取。烘焙它们的脚本没有留下，仓库不能重新算出这 6 个文件。

## 字体

贴图上的文字用 macOS 自带字体绘制，部分招牌把字形转成了立体网格。仓库不含字体文件。

## 版权

`Content/` 和 `Tools/Solace/Models/` 的资产，以及 `Tools/Solace/studio/` 的家具脚本，版权归本仓 [LICENSE](../../../LICENSE) 所列的版权人，保留所有权利。它们不在 MITNC-1.0 的授权范围内，未经许可不得复用。`Content/Characters/Placeholder/` 的占位角色不在此列，适用 MITNC-1.0。

The assets in `Content/` and `Tools/Solace/Models/`, and the furniture scripts in `Tools/Solace/studio/`, belong to the copyright holder named in [LICENSE](../../../LICENSE). All rights reserved. They are not licensed under MITNC-1.0 and may not be reused without permission. The placeholder character in `Content/Characters/Placeholder/` is excepted and is under MITNC-1.0.
