# 换角色

框架只认一份 `AnifyCharacterDefinition` 资产。它写明网格、动作、碰撞、速度和镜头，代码里没有任何角色的名字或骨骼名。

## 接入步骤

1. 把骨骼网格和动作导入 `/Game/Characters/<名字>`。脚底在网格原点，动作原地播放。
2. 新建 Data Asset，类型选 `AnifyCharacterDefinition`，按下表填写。
3. 在 Project Settings → Game → Anify Character 里把 `DefaultCharacter` 指向它，也就是 `Config/DefaultGame.ini` 里的同名项。

| 字段 | 填什么 |
| --- | --- |
| `Mesh` | 骨骼网格 |
| `Locomotion` | 至少填 `Idle` 和 `Walk`。没有填的移动状态用 `Walk`，其余用 `Idle` |
| `Locomotion` 的 `GroundSpeed` | 该动作按原速播放时脚步对应的地面速度，单位 cm/s。填 0 则不随速度变速 |
| `Actions` | 可选的一次性动作。控制台 `Anify.PlayAction <名字>` 或 `PlayCharacterAction` 播放 |
| `Feet` | 左脚、右脚的踝骨与脚掌骨名字，用来放脚下的阴影。留空则不显示 |
| `CapsuleHalfHeight`、`MeshRelativeLocation` | 胶囊半高，以及让脚底落在胶囊底部的偏移 |
| `Parts`、`SlotOverlays` | 可选的附加网格和按材质槽叠加的材质 |
| `AnimClass` | 默认的原生动画实例够用时不要改。需要动画蓝图时换成自己的 |

公寓关卡没有天光和全局光照，房间的反弹光写在公寓材质里。角色材质要自带一点补光，否则背光面是黑的。占位角色的 `M_Placeholder` 用自发光做了最简单的补光，可以照抄。

改完运行 `Anify.Character` 测试。它会检查定义是否生效、动作状态切换，以及走路时脚有没有打滑。

## 重新生成占位角色

占位角色的模型、骨骼、待机和走路动作都由 [placeholder.py](../Tools/Character/placeholder.py) 用 Blender 5.3 生成，再由 [ue_import.py](../Tools/Character/ue_import.py) 导入。

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 \
  --python Tools/Character/placeholder.py
rm -r Content/Characters/Placeholder
"$UE_ROOT/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/AnifyUE.uproject" -run=pythonscript \
  -script="$PWD/Tools/Character/ue_import.py" -unattended -nosplash
```
