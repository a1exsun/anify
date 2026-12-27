# Anify

> The images in `public/` are not covered by the code license. All rights reserved, see [ASSETS.md](ASSETS.md).

> Default test entrypoint: run `node --run test` inside `apps/web`. It runs the Node tests in `tests/*.test.ts`.
> Release/deploy guardrails live in `node --run ci:guard`: a check for unused code + Web tests + a check that the binding types match `wrangler.jsonc` (`node --run cf-typegen` updates them) + typechecks of the app, the tests and the browser tests + build + boundary lint. The build needs the nine [variables](#variables) below.

> Guides: [sign-in and tokens](FIREBASE_AUTH_FLOW.md), [browser tests](docs/local-browser-e2e.md), [mobile release checks](docs/mobile-launch-readiness.md), [where text comes from](docs/text-source-contract.md).

## Variables

`node --run dev` in the [root of the repository](../../README.md#运行) sets all of them. This section is for builds, and for running Web alone in this directory.

These nine are required. For a check or a test any value will do, such as the ones in [verify.yml](../../.github/workflows/verify.yml). The first six come from the configuration of a Firebase web app: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_STORAGE_BUCKET`. The other three are addresses, without a path or a slash at the end:

| Variable | Purpose |
| --- | --- |
| `VITE_WEB_ORIGIN` | Address of the deployed Web, the only page that may open the deployed apartment scene |
| `VITE_STUDIO_ORIGIN` | Studio, for the link on the save page and for the drafts of rooms and worlds |
| `VITE_ADVENTURE_MEDIA_ORIGIN` | Engine origin that links pictures and videos (its `ANIFY_MEDIA_ORIGIN`). Apart from the files of a world, which are paths of Web itself, the page may load them only from there |

The others are optional. Set them in the shell or in `apps/web/.env.local`:

| Variable | Purpose | When empty |
| --- | --- | --- |
| `VITE_DEV_PROXY_TARGET` | Address of Engine for `node --run dev` and `node --run preview` | They stop and name it. A build does not need it |
| `VITE_CODEX_SHELL_PROXY_TARGET` | Address of codex-shell for the same two | They stop and name it. A build does not need it |
| `VITE_WEB_WORKER_PROXY_TARGET` | Web Worker that answers `/mcp` and its sign-in for `node --run dev` | `/mcp` and its sign-in are not available |
| `VITE_GAME_ORIGINS` | Origins that may serve mini-games, separated by commas | No mini-games |
| `VITE_UE_SCENE_URL` | Address of the apartment scene | The explore page says that the scene is unavailable |
| `VITE_SENTRY_DSN` | Error reports to Sentry | No reports |
| `VITE_ENVIRONMENT` | Environment named in the reports | The Vite mode, such as `development` |
| `VITE_RELEASE_SHA` | Commit named in the reports and in the scene diagnostics | No commit in the reports, `local` in the diagnostics |

> 📝 Anify is an **AI companion app** and an **AI-driven adventure game** prototype built during UNIHACK.

[Official website](https://a1exsun.github.io/anify-landing-page/) · [Live demo](https://preview.anify.ai/)

## Inspiration

In a16z's [Top 100 Gen AI Consumer Apps](https://a16z.com/100-gen-ai-apps-5/) ranking, aside from the top-tier general-purpose AIs and the most powerful industry-specific AI tools, the most represented category is **AI companion apps**.

Yet despite the explosive growth of tool AIs, general-purpose AIs, and coding agents over the past two years, our team tried numerous AI companion apps firsthand and found them to be little more than a cover image paired with a character prompt — the bare minimum.

We believe that with LLMs becoming increasingly capable, there's a huge opportunity to design something far more engaging: a **gamified AI companion experience**.

## What It Does

Anify is an AI companion app — but more importantly, it's an **AI-driven adventure game**.

Our core design philosophy is that, compared to awkwardly chatting face-to-face with an AI, an immersive adventure world is far more effective at helping users bond with AI characters, spark conversations, share memorable experiences, and create lasting memories together.

Compared to traditional games, we adopted a highly AI-driven product design approach:

### Core Design Highlights

| Pillar | Description |
| --- | --- |
| **🎭 GM AI storytelling** | Delivering a D&D-style TRPG adventure experience |
| **🧩 Metadata worldbuilding** | Frameworks define world and story skeleton, while quests, plotlines, and dialogue are generated in real time |
| **⚙️ Structured AI+game loop** | Game logic tracks equipment, items, HP, affinity; AI plays inside this system for context-aware interactions |

## How We Built It

We pushed over **1,800 commits in 48 hours** to build this prototype at breakneck speed (though many ideas and features remain unimplemented). The following approaches were instrumental:

- **Battle and exploration scenes** — Battles render in the browser with three.js and React Three Fiber. Exploration runs in an Unreal Engine scene that the web app embeds.
- **Codex-based development workflow** — We use Codex to keep implementation, testing, and review in one verifiable engineering loop.
- **Codex SDK as the server-side AI core** — codex-shell runs role and GM plugins, while the browser consumes a stable authenticated SSE protocol.

## Challenges We Ran Into

- For **user state management**, we converged on one authoritative Engine save shared by Codex plugins and the Web visual client.
- The project underwent **multiple architecture pivots**, which introduced coordination and development challenges along the way.

## Accomplishments We're Proud Of

- A compelling **gamified loop** combining GM-driven adventures, turn-based combat, and town exploration
- A **production-grade AI core** built on the Codex SDK, codex-shell, and Engine MCP, featuring remote memory, tool calling, structured output, and streaming
- **Structured AI context engineering** driven by characters, maps, plotlines, quests, and numerical data — enabling both NPCs and the GM to communicate with players in a deeply immersive way

## What We Learned

Over-relying on AI-driven iteration caused us to lose sight of the project's scope and direction at times — we fell into a cycle of fixing bugs and casually adding features. If we could do it again, we'd invest more upfront in defining the feature scope and architecture.

Overall, this UNIHACK experience reshaped how we think about “vibe coding.” We believe what people call AI coding today is better described as **Agentic Engineering** — only by combining a highly verifiable AI workflow with solid software engineering practices can you build genuinely great products (rather than a simple Snake game or plain AI slop).

## What's Next for Anify

We're excited to announce that during this UNIHACK, our entire team fell in love with the prototype we built — so we've decided to **continue developing Anify** beyond the hackathon. There's so much more we want to do!

Over the coming weeks, we plan to expand Anify with:

- [ ] More characters
- [ ] More scenes
- [ ] More CGs and animations
- [ ] More campaigns and long-form story arcs
- [ ] Deeper, more expansive worldbuilding
- [ ] Battle-damaged character portraits
- [ ] Dynamic Live2D character illustrations
- [ ] D20 skill check mechanics in combat
- [ ] Self-hosted deployment — run your own codex-shell and Engine services

We may not get to everything on this list, but the overall plan is to build out an **8–10 hour story campaign** with a wealth of scenes, characters, and CGs — and release on **Web, Steam, App Store, and Google Play**.
