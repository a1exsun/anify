# apps/web 渲染边界

## Allowed

- `components/routes/styles`
- 仅用于渲染的 hooks（状态选择、事件绑定）
- UI 输入事件映射（把点击/输入转换为 engine command 或 runtime action）
- 纯 UI 设备适配（例如 viewport hack）

## Forbidden

- 业务规则与流程编排
- 直接调用 `fetch`/`WebSocket`/`firebase`/`localStorage`
- 直接调用 `node:*` 模块
- 在 `apps/web` 本地实现 marker/chat/adventure/campaign 等业务状态机

## Exceptions

- 例外必须按文件逐条登记在 `scripts/render-boundary-allowlist.txt`，由 `node --run lint:boundary` 检查，并写清原因。
- 禁止按目录整段放行。

## Review Rule

- Web 层只负责渲染、状态订阅、事件转发。
- 业务编排统一进入 `apps/engine`。
