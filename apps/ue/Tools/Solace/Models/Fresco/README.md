# Fresco  ·  1024 × 1024

每块矩形均为 [左侧起点, 垂直起点, 宽, 高]，不含扩边，坐标位于像素边界。rect_blender 的原点在左下，rect_png 的原点在左上。世界米坐标，origin 对应图块左下，du 和 dv 是覆盖整个图块的两个正轴向量。位置 P 的 u 等于 dot(P − origin, du) / dot(du, du)，v 同理。Blender 中使用 ((x + w u) / 1024, (y + h v) / 1024)，在 PNG 中使用 (x + w u, y + h (1 − v))。不要额外翻转 FBX。法向按 normal 选面，墙的采样面向室内偏 3 mm，匹配用未偏移的 wall_plane。楼板及天花用 XY，前者取光高度 0.025 m，后者 2.898 m。

RGB8 Raw，每通道采样 × 2 为线性增益。沿用 Masks、Clamp 和 mip。先保留已用 Daylight 的面，避免与 Daylight 重复叠乘。其余优先仅限大面墙、天花、地板及其上地毯。墙不包门洞端面和背面，木作、灯带、玻璃与镜子沿用原材质。避免一张图内外夹取时跨块。
