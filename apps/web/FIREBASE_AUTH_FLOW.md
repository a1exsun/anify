# Firebase 鉴权流程

## 概览

线上只用 Firebase Auth 作为身份源。仓库根目录的 `node --run dev` 改用 Firebase 官方的登录模拟器，网页和服务端的代码相同：模拟器签发的 token 没有签名，由本机网关 `tools/local/gateway.ts` 重新签名后再交给 Engine 和 codex-shell。Engine 在非生产环境另外接受一个测试 token，见 [Engine README](../engine/README.md)。

1. 浏览器使用 Firebase Auth 维护登录态。
2. 前端在发起 API 请求前获取 Firebase ID token。
3. `apps/engine` 和 `apps/codex-shell` 的 Worker 各自校验 token，提取 Firebase UID。
4. 两个服务端都按 UID 选择 Durable Object：Engine 存游戏状态，codex-shell 存聊天会话。
5. 直接安装的 Codex 插件，以及 Claude、ChatGPT 这类网上的 AI，通过 Web Worker OAuth 获取不透明 Anify token，每次都要玩家在 `/authorize` 看过谁在申请、能做什么、发到哪里，再点“允许”；Web Worker 在服务端管理对应的 Firebase 会话并向 Engine 或 Studio 转发当前 Firebase ID token。能收到授权的网址见 `server/anify-oauth.ts` 的 `CLOUD_CALLBACKS`。

## 用自己的 Firebase 项目

在 Firebase 控制台的 Authentication 里设置：

- **登录方式**：启用邮箱密码。Web 和 Studio 的登录页还固定显示 Google 和 Apple 按钮，没启用的那个点了会报错，不影响其他方式。代码不用匿名、手机号和邮件链接登录。
- **授权域名**：填浏览器打开 Web 和 Studio 时用的域名，不带协议和端口；本地开发用 `localhost`。Google 和 Apple 登录的弹窗、两种邮件里的返回地址都要求域名在这个列表里。Engine 和 codex-shell 只校验 token，不用填。漏填时两种邮件都发不出去，新账号也就无法验证邮箱。
- **邮件模板的操作链接**：保留默认的 Firebase 页面，不要改成 Web 的 `/login`。这个链接由各种邮件共用，而 `/login?oobCode=…` 只会重设密码，不会验证邮箱，改了以后新注册的邮箱账号就无法登录。

代码发出两种邮件：

| 邮件 | 何时发出 | 处理完后返回 |
| --- | --- | --- |
| 验证邮箱 | 邮箱密码注册后。验证之前不能登录 | Web 的 `/login`，打开过房间草稿或授权页的人登录后接着回到那里 |
| 重设密码 | 在登录页找回密码时 | Web 的 `/login`，Studio 的 `/sign-in`，域名是发出请求的那个页面 |

`VITE_FIREBASE_AUTH_DOMAIN` 填 `<项目 ID>.firebaseapp.com`，登录弹窗从这里打开。部署时由变量 `FIREBASE_PROJECT_ID` 得出，不用另填。页面只从 `VITE_FIREBASE_STORAGE_BUCKET` 这个存储桶和 Google 账号加载头像。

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
- Engine、codex-shell 和 Studio 用同一个函数（`packages/firebase-auth`）验证 JWT：Google 的签名、issuer、audience、过期时间、UID 和邮箱，缺一不可。
- 邮箱没有验证的 token 一律拒绝：Engine 和 codex-shell 都返回 403 和 `EMAIL_NOT_VERIFIED`，网页显示“请先验证邮箱，再重新登录”。
- 校验通过后提取 `payload.sub` 作为 Firebase UID。
- 网页和服务端必须用同一个 Firebase 项目，否则服务端拒绝登录。部署时它们都读变量 `FIREBASE_PROJECT_ID`。

### 会话绑定

- 游戏状态、聊天会话和用户相关能力都绑定到同一个 UID。
- Web、codex-shell 和直接安装的 Codex 插件最终都使用同一个 Firebase UID 和同一份 Engine 状态。

## Token 生命周期

- Firebase SDK 负责浏览器端 token 刷新与持久化。
- 服务端只信任已验证的 token，不信任客户端自报 UID。

## 相关代码

- 浏览器登录态与 token：`src/lib/auth/current-user.ts`
- 登录跳转：`src/routes/__root.tsx`
- 共享 API 封装：`src/lib/api.ts`、`src/lib/codex-shell/client.ts`、`src/lib/account/transport.ts`
- 插件 OAuth：`src/routes/authorize.tsx`、`server/anify-oauth.ts`、`worker/anify-worker.ts`
- 三个服务共用的 token 检查：`packages/firebase-auth/index.ts`
- Engine 鉴权：`apps/engine/worker/auth.ts`
- codex-shell 鉴权：`apps/codex-shell/src/worker/firebaseJwt.ts`
