# 重建公寓

仓库里已经有生成好的资产，只有要改模型、贴图或布局时才需要这一页。重建会覆盖 `Content/Solace`。

需要 Blender 5.3，以及带 `numpy`、`scipy`、`Pillow` 的 Python。绘图脚本使用 macOS 自带字体，只能在 macOS 上得到相同的贴图。

| 位置 | 内容 |
| --- | --- |
| `Tools/Solace/plan.py` | 墙体与家具的占地 |
| `Tools/Solace/model.py` | 公寓建筑、合并家具、烘焙受光和反射 |
| `Tools/Solace/studio/` | 每组家具的建模和绘图脚本，定稿在 `Tools/Solace/Models/` |
| `Tools/Solace/harbour/` | 港城的建模和绘图脚本，以及导入 UE 的部分 |
| `Tools/Solace/level.py` | 导入全部资产并生成关卡 |

```bash
BL=/Applications/Blender.app/Contents/MacOS/Blender
H=Tools/Solace/harbour
export SOLACE_OUT="$PWD/Intermediate/Solace"

"$BL" -b --factory-startup --python-exit-code 1 -P Tools/Solace/model.py
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/build.py"        # 末尾加 -- <组名> 只生成一部分
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/shade.py"
python3 "$H/dapple.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/city_book.py"
"$BL" -b Saved/Solace/Meridian.blend -t 4 --python-exit-code 1 -P "$H/voxelize.py"
python3 "$H/afterrain.py" && python3 "$H/vesper.py" && python3 "$H/sprays.py"
"$BL" -b --factory-startup --python-exit-code 1 -P "$H/corona.py"

"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" -run=pythonscript \
  -script="$PWD/Tools/Solace/level.py" -AllowCommandletRendering -unattended -nosplash
```

`Tools/Solace/studio/pigments.py` 把定稿贴图放回家具脚本旁边，单独运行某组家具的建模脚本前先执行它。
