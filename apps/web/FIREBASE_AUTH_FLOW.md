# Firebase 鉴权流程

## 概览

Anify 当前只保留线上 Firebase Auth 作为身份源：

1. 浏览器使用 Firebase Auth 维护登录态。
2. 前端在发起 API 请求前获取 Firebase ID token。
3. `apps/engine` Worker 校验 token，提取 Firebase UID。
4. 服务端基于 UID 绑定 Durable Object 中的玩家会话与游戏状态。
5. 直接安装的 Codex 插件通过 Web Worker OAuth 获取不透明 Anify token；Web Worker 在服务端管理对应的 Firebase 会话并向 Engine 转发当前 Firebase ID token。

## Web 端流程

### 认证状态

- 浏览器端通过 Firebase SDK 监听登录状态变化。
- 未登录时跳转到登录/注册/找回密码页面。
- 已登录时使用 `user.getIdToken()` 获取最新 ID token。

### API 请求

- Web 端请求通过共享 API 封装自动附加 `Authorization: Bearer <idToken>`。

```ts
const user = auth.currentUser;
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

### 会话绑定

- 服务端使用 Firebase UID 定位玩家 Durable Object 会话。
- 游戏状态、聊天会话和用户相关能力都绑定到同一个 UID。
- Web、codex-shell 和直接安装的 Codex 插件最终都使用同一个 Firebase UID 和同一份 Engine 状态。
- 本地 Web 开发复用 preview Worker 的 OAuth provider，不要求 Firebase Functions 或 Firestore emulator。

## Token 生命周期

- Firebase SDK 负责浏览器端 token 刷新与持久化。
- 前端每次调用 API 时都应优先读取当前用户的最新 token。
- 服务端只信任已验证的 token，不信任客户端自报 UID。

## 相关代码

- 浏览器认证入口：`src/routes/__root.tsx`
- 共享 API 封装：`src/lib/api.ts`
- 服务端鉴权与会话：`apps/engine/worker/auth.ts`
