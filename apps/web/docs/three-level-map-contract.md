# Three-Level Map Contract

本文档定义 `anify-web` 与 `anify-engine` 在三层地图上的唯一数据契约。

## 1. 目标层级

- L1: `Realm`（六重界域）
- L2: `Region`
- L3: `Location`（实际是 metadata 里的 `Area`）

## 2. 类型约定

- `Realm.fogState`: `'hidden' | 'partial' | 'clear'`
- `Region`: `id/name/realmId/unlocked/requirements/defaultAreaId/mapX/mapY`
- `Area.regionId`: 所有需要出现在 L3 地图中的区域都必须提供，并指向同一世界内存在的 `Region.id`

## 3. 权威数据来源

`anify-engine` 返回的世界 metadata 是唯一来源。Anthromyth 规范化流程负责生成完整的
`realms`、`regions` 和区域归属；`anify-web` 只投影这些权威数据，不生成 realm、region
或 location。

共享世界类型仍允许不参与三层地图的内容省略 `regions` 或 `Area.regionId`；这些内容不会被
Web 地图合成或显示。对于 Anthromyth，缺少 region 或引用不存在的 region 属于内容契约错误，
应在内容生成/测试阶段修复。

## 4. Web 投影规则

1. L1 直接投影 `metadata.realms`。
2. L2 直接投影 `metadata.regions`，并按 `Region.realmId` 归属到 realm。
3. L3 直接投影 `metadata.areas`，并按 `Area.regionId` 归属到 region。
4. 不完整或无效的关联不会触发临时分组、默认种子或兼容链路。

## 5. 验收清单

1. 打开地图可看到 L1 六重界域。
2. 选择可进入 realm 后，可下钻 L2 region 列表。
3. 选择 region 后，可下钻 L3 location 列表。
4. 点击 L3 location 能触发 `map.travel <areaId>` 并跳转对应页面。
5. Anthromyth metadata 中每个可显示区域都引用有效 region，且不存在运行时合成的地图层级。
