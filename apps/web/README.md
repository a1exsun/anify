# Anify

> The images in `public/` are not covered by the code license. All rights reserved, see [ASSETS.md](ASSETS.md).

> Default test entrypoint: run `node --run test` inside `apps/web`. It executes the root Web/GUI Node test suite in `tests/*.test.ts`.
> Release/deploy guardrails live in `node --run ci:guard`: Web tests + app typecheck + build + boundary lint + a check that the build has one copy of three.

> 📝 Anify is an **AI companion app** and an **AI-driven adventure game** prototype built during UNIHACK.

<p align="center">

<a href="https://a1exsun.github.io/anify-landing-page/"><img src="https://img.shields.io/badge/%F0%9F%8C%90_Official_Website-Visit-8B5CF6?style=for-the-badge" alt="Official Website" /></a>
&nbsp;
<a href="https://preview.anify.ai/"><img src="https://img.shields.io/badge/%F0%9F%8E%AE_Live_Demo-Play_Now-EC4899?style=for-the-badge" alt="Live Demo" /></a>
&nbsp;
<a href="https://discord.gg/RMhmQ5GV"><img src="https://img.shields.io/badge/%F0%9F%92%AC_Discord-Join_Us-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Discord" /></a>

</p>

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
| **📸 AI-generated scenes** | Gaussian Splatting worlds created rapidly; 8 town scenes + multiple adventure scenes built in 48 hours |
| **⚙️ Structured AI+game loop** | Game logic tracks equipment, items, HP, affinity; AI plays inside this system for context-aware interactions |

![Anify Screenshot 1](https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev/img/img.png)

![Anify Screenshot 2](https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev/img/img_1.png)

![Anify Screenshot 3](https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev/img/img_2.png)

![Anify Screenshot 4](https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev/img/img_3.png)

## How We Built It

We pushed over **1,800 commits in 48 hours** to build this prototype at breakneck speed (though many ideas and features remain unimplemented). The following approaches were instrumental:

- **[World Lab's Marble](https://marble.worldlabs.ai/)** — We used it to directly generate Gaussian Splatting scenes.
- **Code-driven game engine** — Instead of Unity or Unreal, we built a lightweight engine on top of three.js and React Three Fiber. Compared to traditional GUI-based engines, a pure code-driven engine is far better suited for rapid iteration by coding agents.
- **Codex-based development workflow** — We use Codex to keep implementation, testing, and review in one verifiable engineering loop.
- **Codex SDK as the server-side AI core** — codex-shell runs role and GM plugins, while the browser consumes a stable authenticated SSE protocol.

## Challenges We Ran Into

- We initially attempted to build game scenes with **Unity**, but the resulting assets were too large for web delivery, so we pivoted to Gaussian Splatting scenes.
- For **user state management**, we converged on one authoritative Engine save shared by Codex plugins and the Web visual client.
- The project underwent **multiple architecture pivots**, which introduced coordination and development challenges along the way.

## Accomplishments We're Proud Of

- A **lightweight web 3D game engine** that seamlessly combines Gaussian Splatting scene rendering with R3F physics, supporting collision bodies, interaction points, particle effects, movement, jumping, and FOV control
- An intuitive **Gaussian scene editor** with visual configuration for characters, scene transitions, ground-level Y-axis, and scale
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
