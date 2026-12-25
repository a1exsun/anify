# Anify Web Feature List

## /explore

8. 交互点五种动作：dialogue、scene-switch、teleport、open-map、panel
9. 对话树导航（entry node → multi-node）
10. 玩家文字输入 + NPC回复
11. 对话中弹出任务邀约（accept/reject/shelve）
12. 对话后果：grant_item、offer_quest、set-flag
13. GameDock: Character面板（属性/装备/魔法书）
14. GameDock: Inventory面板（装备/消耗/材料/其他）
15. GameDock: Tasks面板（任务+每日任务）
16. GameDock: Map面板（六界域→区域→地点，传送）
17. GameDock: Home按钮
18. Shop面板 — 分类购买，购物车，折扣，多货币

## /adventure

1. codex-shell SSE 流式叙事（message.delta 实时累积）
2. GM 插件按 Engine 冒险记录自动发起一次首轮叙事
3. SYSTEM_MESSAGE 只投影权威 tier/title/description，不在 Web 生成骰点
4. 消息自动滚动到底部
5. 流式文本脉冲动画
6. 加载指示器（三点脉冲）
7. 错误状态 + 重试按钮
8. NPC 对话全屏覆盖层（立绘 + 对话气泡）
9. NPC 立绘显示（仅在 portrait 可用时渲染）
10. NPC 对话气泡（交错入场动画）
11. NPC 选择按钮（快捷按钮，切换颜色状态）
12. 返回冒险按钮
13. 选择按钮系统 — 解析 GM 的 CHOICES marker 并原样回传选项文字
14. 自由文字输入 — 提交到当前 GM run
15. 队伍对话 — 私聊调用单角色插件，群聊调用排序后的 1–2 个角色插件
16. BATTLE marker → 刷新 Engine save，并在权威 battleState 出现后跳转 /battle
17. 返回按钮 → 向 Engine 提交用户返回意图后跳转 /explore
18. SSE 监听：run.started、message.delta/replace/completed、run.completed/failed/cancelled
19. 所有 marker 仅驱动显示、刷新与导航，不产生游戏状态
20. ADVENTURE_END marker → 返回 /explore
21. 新冒险通过 GM 插件启动，Web 不构造存档或冒险业务状态
22. 战斗结束检测 — 监视 battleState 变化
23. GameDock 顶部导航栏
24. 静态背景图
25. Liquid-Glass UI 组件
26. 响应式布局（移动端 safe-area）

## /battle

1. Gaussian Splatting 背景（grand-noble-castle_500k.spz）
2. 相机系统 — 多位置/动画（敌人聚焦、盟友注视、重置）
3. 3D 交互立绘 — 敌人前排/盟友后排
4. 立绘预加载
5. 点击立绘 → 相机平滑聚焦
6. 相机重置按钮
7. 团队状态显示 — 名字、等级、HP/MP条、状态效果
8. 战斗数值来自 Engine 权威 resumeCheckpoint.battleState
9. 盟友立绘/对话来自 record.adventure.party_character_ids 与世界角色元数据，不进入回合数值
10. 敌人对话保留本地 mock；队友对话调用所选单角色插件且无 opening mock
11. SPD 累加器时间线（8槽位，100点阈值）
12. 回合顺序面板（左上角，颜色区分敌我）
13. 自动滚动（每3秒）
14. 当前回合指示器
15. Attack — 选择敌人目标
16. Skill — 技能列表，MP消耗，目标类型
17. Item — 显示 Engine 返回的可用道具操作
18. Flee — 提交 Engine 意图并按权威存档导航
19. 目标选择系统 — 点击立绘执行操作
20. 动态目标提示
21. Engine 权威战斗日志
22. 日志预览（右上角，最近5条）
23. 全量日志覆盖层
24. 日志条目着色（Victory琥珀, defeated红, CRITICAL黄, healed绿）
25. 玩家 HP/MP 状态条
26. 2x2 操作按钮网格（Attack, Skill, Item, Flee）
27. 技能列表下拉（最多5个可见）
28. 战斗对话输入框（队友单插件、敌人本地 mock）
29. GameDock 顶部栏
