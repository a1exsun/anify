# 每小时交付进度

在仓库根目录执行 `node tools/progress/hourly.mjs ../anify-progress.html`。生成时需已登录的 GitHub CLI 和网络，读取公开 dev 最近 100 条提交和 Verify 运行，浏览时不访问网络。每次生成原子替换同一个文件。超过一小时未更新会显示过期提示。

按墨尔本时间列出最近六个小时。任务清单和人工核实的交付记录在 `milestones.json`，公开项要有提交号。本地验证、代码公开、CI 成功和实际部署分别记录。没有交付记录的小时如实留空。

## 历史验收看板


直接用浏览器打开 `index.html`，不需要构建、服务器或网络。

## 更新进度

`progress.data.js` 是唯一数据源，百分比、分项统计和更新时间都由它算出，不能手填。以下命令在仓库根目录执行，只需要 Node.js：

```sh
node tools/progress/cli.mjs check
node tools/progress/cli.mjs set m1-rules --status doing --progress "背包规则已完成，正在写任务规则。"
node tools/progress/cli.mjs set m2-environment --status blocked --blocker "说明在等什么。"
node tools/progress/cli.mjs set m1-rules --status accepted --progress "已完成。" --evidence "local-real:单元测试全部通过。"
```

里程碑在新框架 Preview 上实测后，单独记录；传入空文字可撤销：

```sh
node tools/progress/cli.mjs preview m2 "两台真机竖屏主流程通过。"
```

`set` 和 `preview` 会自动写入更新时间，校验不过就不写文件。增删任务或里程碑时直接编辑数据文件，再运行 `check`。更新后重新打开页面即可。

## 离线快照

```sh
node tools/progress/cli.mjs snapshot /path/to/progress.html
```

生成一个可单独发送、断网打开的 HTML 文件，内容停在生成时的数据。

## 计算规则

- 总百分比是等权任务验收比例，不代表工作量或上线进度：已验收任务数 ÷ 全部任务数，向下取整。
- 待验收、进行中和受阻都不计入已验收。
- “Preview 已实测的里程碑”单独记录，与百分比互不影响。只有新框架在 Preview 上的真实测试才算，本地测试和现有预览站的检查都不算。
- 没有任务的里程碑显示“尚未拆分任务”，不计入分母。拆分出新任务后，总百分比可能下降。
- 2026-12-25 新增里程碑“UI 原版界面迁移”，共 10 项，排在 M2 之前。原有 40 项任务都保留，id 和证据没有删除，已验收仍是 13 项。分母从 40 变为 50，总百分比因此从 32% 降到 26%，不代表进度倒退。

| 状态 | 含义 | 要求 |
| --- | --- | --- |
| `planned` | 未开始 | |
| `doing` | 进行中 | |
| `blocked` | 受阻 | 写明阻塞原因 |
| `review` | 待验收，执行者已完成自测 | 至少一条证据 |
| `accepted` | 已验收，由维护者确认 | 至少一条证据 |

证据类型分为 `review`（人工核对）、`mock`（模拟环境）、`local-real`（本地真实运行）和 `cloud-real`（云端真实服务）。模拟通过不能写成真实服务可用。

## 公开内容

数据文件会随仓库公开。只写玩家和贡献者看得懂的进展与验证范围，不写提交号、账户、权限和运维步骤。校验会拒绝网址、邮箱、本机路径、提交号、常见内部编号、账户与权限细节和疑似密钥，但识别不了所有敏感信息，提交前仍要人工看一遍。

证据记录的是当时的结果。其中的数量和“修复前”的对照来自当时的内部开发版本，公开历史里未必能找到。扫描和来源核对要写明范围，不能让人误以为已经覆盖最终公开历史。

## 测试

```sh
node --test tools/progress/progress.test.mjs
node tools/progress/verify-browser.mjs
```

两条都已纳入根目录的 `node --run verify`。第一条没有任何依赖。第二条需要已安装的 Playwright 和本机 Google Chrome，会断网打开页面，检查 Chrome 和 WebKit 的手机与桌面布局、筛选、详情和特殊数据，默认不写任何文件。可以在末尾加 `chromium` 或 `webkit` 只跑一种，也可以用 `PLAYWRIGHT_MODULE` 指定 Playwright 入口文件。加 `--page <快照文件>` 检查离线快照，加 `--screenshots <目录>` 保存截图。截图很快会过时，请存到仓库外，不要提交。
