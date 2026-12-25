# Firebase 鉴权流程

## 概览

Anify 只用线上 Firebase Auth 作为身份源。Engine 在非生产环境另外接受一个测试 token，见 [Engine README](../engine/README.md)。

1. 浏览器使用 Firebase Auth 维护登录态。
2. 前端在发起 API 请求前获取 Firebase ID token。
3. `apps/engine` 和 `apps/codex-shell` 的 Worker 各自校验 token，提取 Firebase UID。
4. 两个服务端都按 UID 选择 Durable Object：Engine 存游戏状态，codex-shell 存聊天会话。
5. 直接安装的 Codex 插件通过 Web Worker OAuth 获取不透明 Anify token；Web Worker 在服务端管理对应的 Firebase 会话并向 Engine 转发当前 Firebase ID token。

## Web 端流程

### 认证状态

- 浏览器端通过 Firebase SDK 监听登录状态变化。
- 未登录访问非公开页时跳转到 `/login`，找回密码也在这一页。邮箱密码登录要求邮箱已验证。
- 已登录时使用 `user.getIdToken()` 获取最新 ID token。

### API 请求

- 发往 Engine 的请求通过共享 API 封装自动附加 `Authorization: Bearer <idToken>`。codex-shell 和账户接口有各自的封装，附加方式相同。

```ts
const user = getCurrentAuthUser();
const idToken = user ? await user.getIdToken() : null;

const headers = {
  ...options.headers,
  ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
};
```

## 服务端流程

### Token 校验

- Worker 从 `Authorization` 头读取 token。
- 服务端使用 Firebase/Google JWKS 验证 JWT 签名、issuer 和 audience。
- 校验通过后提取 `payload.sub` 作为 Firebase UID。
- 换 Firebase 项目时，`apps/engine/wrangler.jsonc` 和 `apps/codex-shell/wrangler.jsonc` 里每一处 `FIREBASE_PROJECT_ID` 也要换成新的项目编号，否则服务端拒绝登录。

### 会话绑定

- 游戏状态、聊天会话和用户相关能力都绑定到同一个 UID。
- Web、codex-shell 和直接安装的 Codex 插件最终都使用同一个 Firebase UID 和同一份 Engine 状态。
- 本地 Web 开发复用 preview Worker 的 OAuth provider，不要求 Firebase Functions 或 Firestore emulator。

## Token 生命周期

- Firebase SDK 负责浏览器端 token 刷新与持久化。
- 前端每次调用 API 时都应优先读取当前用户的最新 token。
- 服务端只信任已验证的 token，不信任客户端自报 UID。

## 相关代码

- 浏览器登录态与 token：`src/lib/auth/current-user.ts`
- 登录跳转：`src/routes/__root.tsx`
- 共享 API 封装：`src/lib/api.ts`、`src/lib/codex-shell/client.ts`、`src/lib/account/transport.ts`
- 插件 OAuth：`src/routes/authorize.tsx`、`server/anify-oauth.ts`、`worker/anify-worker.ts`
- Engine 鉴权：`apps/engine/worker/auth.ts`
- codex-shell 鉴权：`apps/codex-shell/src/worker/firebaseJwt.ts`
