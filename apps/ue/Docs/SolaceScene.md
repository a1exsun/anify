# 重建公寓

仓库里已经有生成好的资产，只有要改模型、贴图或布局时才需要这一页。重建会覆盖 `Content/Solace`。

需要 Blender 5.3，以及带 `numpy`、`scipy`、`Pillow` 的 Python。少数脚本还要别的包，用到时再装：

| 包 | 用途 |
| --- | --- |
| `shapely` | `studio/inlay/cutting.py`，重新切分屏风的镶嵌图案 |
| `verovio`、`resvg_py` | `studio/nocturne/ferry.py`，重新排钢琴上的曲谱 |
| `playwright` | `scene_e2e.py`，见[嵌入网页](SolaceBridge.md) |

绘图脚本使用 macOS 自带字体，只能在 macOS 上得到相同的贴图。

| 位置 | 内容 |
| --- | --- |
| `Tools/Solace/plan.py` | 墙体与家具的占地 |
| `Tools/Solace/model.py` | 公寓建筑、合并家具、烘焙受光和反射 |
| `Tools/Solace/studio/` | 每组家具的建模和绘图脚本，定稿在 `Tools/Solace/Models/` |
| `Tools/Solace/harbour/` | 港城的建模和绘图脚本，以及导入 UE 的部分 |
| `Tools/Solace/level.py` | 导入全部资产并生成关卡 |
| `Tools/Solace/door.py`、`bench.py`、`room.py` | 通往房间的门、创作场景的工作台，以及运行时加载的房间所用的材质 |

```bash
BL=/Applications/Blender.app/Contents/MacOS/Blender
H=Tools/Solace/harbour
export SOLACE_OUT="$PWD/Intermediate/Solace"

python3 Tools/Solace/surfaces.py
"$BL" -b --factory-startup --python-exit-code 1 -P Tools/Solace/model.py
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/build.py"        # 末尾加 -- <组名> 只生成一部分
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/shoreline.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/shade.py"
python3 "$H/dapple.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/city_book.py"
"$BL" -b Saved/Solace/Meridian.blend --python-exit-code 1 -P "$H/check_book.py"   # 核对整城文件与清单一致
"$BL" -b Saved/Solace/Meridian.blend -t 4 --python-exit-code 1 -P "$H/voxelize.py"
python3 "$H/afterrain.py" && python3 "$H/vesper.py" && python3 "$H/sprays.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/corona.py"

"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" -run=pythonscript \
  -script="$PWD/Tools/Solace/level.py" -AllowCommandletRendering -unattended -nosplash
```

房间的门、工作台和房间材质不在关卡里，单独生成，不用重建整套公寓：

```bash
"$BL" -b --factory-startup --python-exit-code 1 -P Tools/Solace/door.py
"$BL" -b --factory-startup --python-exit-code 1 -P Tools/Solace/bench.py
"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" -run=pythonscript \
  -script="$PWD/Tools/Solace/room.py" -AllowCommandletRendering -unattended -nosplash
```

## 贴图

上面的步骤直接使用 `Tools/Solace/Models/` 里的定稿贴图。改了某个绘图脚本，先重画再重建：

- 港城：`python3 "$H/<名字>_art.py"`，以及 `fenestra.py`、`leaded.py`、`paint.py`、`pavers.py`、`pilot.py`、`tideprint.py`、`weather.py`。结果直接写到 `Models/Meridian/`。
- 家具：绘图脚本把 PNG 写在自己旁边，确认后复制到 `Models/`，对应的文件见 `studio/pigments.json`。三张要先有中间图：`pantry/enamel.py` 之前用 Blender 运行 `flute.py`，`laundry/spin.py` 之前用 Blender 运行 `drum.py`，`nocturne/keys.py` 之前运行 `python3 ferry.py`。

## 家具

建模脚本需要旁边有贴图，先运行 `studio/pigments.py` 把定稿贴图放过去。模型写在脚本旁边，确认后复制到 `Models/` 里同名的 `.blend`。

重新生成沙发或绿植后，还要用 `remap.py` 重排贴图坐标，否则和定稿不一致。它读取 `Tools/Solace/Models/` 里的 `Sofa` 和 `Conservatory`，结果写到 `Tools/Solace/revision/`，不改形状：

```bash
S=Tools/Solace/studio
python3 "$S/pigments.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$S/loam/drape.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$S/botany/botany.py"
cp "$S/loam/Sofa.blend" Tools/Solace/Models/Sofa/
cp "$S/botany/Conservatory.blend" Tools/Solace/Models/Conservatory/

mkdir -p Tools/Solace/revision/{Sofa,Conservatory}
"$BL" -b --factory-startup --python-exit-code 1 -P "$S/remap.py"
cp Tools/Solace/revision/Sofa/Sofa.blend Tools/Solace/Models/Sofa/
cp Tools/Solace/revision/Conservatory/Conservatory.blend Tools/Solace/Models/Conservatory/
rm -r Tools/Solace/revision
```
