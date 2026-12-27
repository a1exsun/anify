# 第三方代码与许可

[MITNC-1.0](../LICENSE) 只适用于 Anify 贡献者有权授权的原创代码。`apps/web/public/`、`apps/web/scripts/icons/` 和 `apps/codex-shell/plugins/` 的图片，以及 `apps/ue` 的资产和家具脚本，保留所有权利，见 [Web](../apps/web/ASSETS.md)、[Codex Shell](../apps/codex-shell/plugins/ASSETS-LICENSE.md) 和 [UE](../apps/ue/Docs/Assets.md) 的素材版权。`rooms/` 里的房间、`worlds/` 里的世界和 `characters/` 里的人物采用 CC BY 4.0，不适用 MITNC-1.0，见[房间](../rooms/LICENSE)、[世界](../worlds/LICENSE)和[人物](../characters/LICENSE)各自的许可，例外写在里面。人物 `lynn`、`lyra`、`thera` 是例外：文字和立绘保留所有权利。正式世界 `worlds/anthromyth/world.json` 是例外：文字保留所有权利，不采用 CC BY 4.0，也不适用 MITNC-1.0；它引用的图片同样保留所有权利，不在仓库里。下列第三方内容不在其内，各自的许可和声明原样保留。npm 依赖不在仓库里，许可见各包自带的声明，版本见 `pnpm-lock.yaml`。

| 路径 | 来源 | 许可 |
| --- | --- | --- |
| `LICENSE` | [the-shop/mitnc](https://github.com/the-shop/mitnc) 提交 `c60939f`，只改了版权行 | 许可正文 |
| `apps/web/src/components/ui/liquid-glass.tsx` | 改写自 [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react) | MIT，[声明](../apps/web/src/components/ui/THIRD_PARTY_LICENSES.md) |
| `apps/web/src/components/ui/dock.tsx` | 改写自 [Magic UI](https://github.com/magicuidesign/magicui) 的 Dock | MIT，[声明](../apps/web/src/components/ui/THIRD_PARTY_LICENSES.md) |
| `apps/web/public/assets/icons/brands/` | [Simple Icons](https://github.com/simple-icons/simple-icons)、Google 登录按钮标志；商标归各品牌 | CC0-1.0、Google 品牌指南，[声明](../apps/web/src/components/ui/THIRD_PARTY_LICENSES.md) |
| `apps/engine/deploy/comfyui/workflows/*.json` | 改写自 [Comfy-Org/workflow_templates](https://github.com/Comfy-Org/workflow_templates) 提交 `9b91285` | MIT，[声明](../apps/engine/deploy/comfyui/workflows/LICENSE) |
| `apps/studio` 的模板代码，以及 `public/images/` 的图片 | [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) v2.2.1，团队在其上开发 | MIT，[声明](../apps/studio/LICENSE.shadcn-admin) |
| `apps/studio/src/components/ui/`、`src/assets/logo.tsx` 的图标 | [shadcn/ui](https://github.com/shadcn-ui/ui)、[Lucide](https://github.com/lucide-icons/lucide) | MIT、ISC 与 MIT，[声明](../apps/studio/THIRD_PARTY_NOTICES.md) |
| `apps/web/games/riichi-3d/model/fonts/` | [Noto Serif SC](https://github.com/notofonts/noto-cjk) 粗体，只留牌面用到的 17 个字 | SIL Open Font License 1.1，[许可](../apps/web/games/riichi-3d/model/fonts/LICENSE) |

网页和 Studio 构建时把打进包的依赖的许可，连同上面的声明，写进 `/licenses.txt`。

编译后的 Unreal Engine 随场景网页包提供，受 [Epic 的许可协议](https://www.unrealengine.com/eula/unreal)约束，不在本仓许可范围内。仓库不含引擎代码。包里的 `NOTICES.txt` 写有 Epic 的归属和免责声明，以及包内第三方组件的许可，由[打包命令](../apps/ue/host/notices.ts)按引擎的记录生成。

Codex Shell 的容器镜像包含 npm 包 `@openai/codex`，许可为 Apache-2.0。它的 Linux 版还带有 bubblewrap（LGPL-2.0-or-later）、zsh 和 ripgrep，各自适用自己的许可。

`gsap` 和 `@gsap/react` 只作为 npm 依赖使用，适用 [GSAP 标准许可](https://gsap.com/standard-license)：可免费商用，不得用于与 Webflow 竞争的可视化动画制作工具，不得去掉其版权声明。

3D 麻将的模型 `riichi.glb` 里的牌面是画成图片的字：汉字用上面的 Noto Serif SC，角上的数字用 Lato。

Web 的字体来自 npm 依赖 `@fontsource/lato`（[Lato](https://www.latofonts.com)）和 `@fontsource/cinzel`（[Cinzel](https://github.com/NDISCOVER/Cinzel)），构建时原样打包，许可为 SIL Open Font License 1.1，[声明](../apps/web/src/components/ui/THIRD_PARTY_LICENSES.md)。
