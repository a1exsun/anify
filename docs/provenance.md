# 第三方代码与许可

[MITNC-1.0](../LICENSE) 只适用于 Anify 贡献者有权授权的原创代码。下列第三方内容不在其内，各自的许可和声明原样保留。npm 依赖不在仓库里，许可见各包自带的声明，版本见 `pnpm-lock.yaml`。

| 路径 | 来源 | 许可 |
| --- | --- | --- |
| `LICENSE` | [the-shop/mitnc](https://github.com/the-shop/mitnc) 提交 `c60939f`，只改了版权行 | 许可正文 |
| `packages/core/src/rules.ts` 的骰子混合函数 | Tommy Ettinger 的 mulberry32 算法，自行实现 | 公有领域 |
| `apps/web/src/components/ui/liquid-glass.tsx`、`liquid-glass-maps.ts`、`liquid-glass-shader.ts` | 改写自 [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react) 和 [shuding/liquid-glass](https://github.com/shuding/liquid-glass) | MIT，[声明](../apps/web/src/components/ui/THIRD_PARTY_LICENSES.md) |
| `apps/web/src/components/ui/dock.tsx` | 改写自 [Magic UI](https://github.com/magicuidesign/magicui) 的 Dock | MIT，[声明](../apps/web/src/components/ui/THIRD_PARTY_LICENSES.md) |
| `apps/web/worker-configuration.d.ts` | Wrangler 生成的 Workers 运行时类型，Cloudflare 和 Microsoft | Apache-2.0，声明在文件开头 |
| `apps/web/src/assets/react.svg` | Vite 的 React 模板 | MIT |

`gsap` 和 `@gsap/react` 只作为 npm 依赖使用，适用 [GSAP 标准许可](https://gsap.com/standard-license)：可免费商用，不得用于与 Webflow 竞争的可视化动画制作工具，不得去掉其版权声明。
