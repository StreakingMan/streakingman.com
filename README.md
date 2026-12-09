# streakingman.com

个人站点。**重做中**：现在线上只有一张临时名片（`src/pages/index.astro`：简介 + 项目，标注建设中）；
原来的 3D 首页、博客、知识库、猫咪、作品页已下线，代码在 git 历史里（`a4fd1d0` 及以前）。

技术栈：**Astro 7** · Tailwind CSS 4 · Content Collections（Git 即 CMS）·
Pagefind 全文搜索 · React 19 + react-three-fiber（首页 WebGL island）。
阅读类页面 0 KB 框架 JS；WebGL 仅首页、以 `client:only` island 加载，独立 chunk。

部署：推 `main` 由 GitHub Actions 构建并推到阿里云 ECS（Caddy 托管静态文件）。
怎么跑的、备案通过后的切换清单见 [docs/self-host.md](docs/self-host.md)。

## 开发

```bash
pnpm install
pnpm dev        # 本地开发 http://localhost:4321
pnpm build      # 构建到 dist/
pnpm preview    # 预览构建产物
```

## 目录结构

```
content/            # ← Obsidian 直接打开此目录编辑
├─ garden/          # 知识笔记（短、原子化、双链）
└─ blog/            # 长文
src/
├─ pages/           # 文件路由（/, /projects, /garden, /blog, /cats）
├─ layouts/         # Base（全局壳）/ Note（阅读排版）
├─ components/      # 纯静态 .astro 组件（含 Search / GraphView）
├─ islands/         # 需客户端 JS 的组件（HeroScene R3F）
├─ assets/          # 构建期优化的资源（fonts / cats 图片）
├─ data/            # 结构化数据（cats）
├─ config.ts        # 作品 / 链接配置
├─ content.config.ts# 内容集合 schema（Zod 强约束）
└─ styles/global.css
scripts/gen-llms.mjs     # 构建后生成 llms.txt / llms-full.txt
deploy/site-deploy.sh    # 服务器上的部署入口（GitHub Actions 通过 SSH 调它）
public/                  # 原样资源（favicon、ads.txt）
.claude/skills/distill/  # 蒸馏 skill：对话 → 知识笔记
```

## 内容工作流

对话结束后执行 `/distill`，把值得沉淀的知识蒸馏为一篇 garden 笔记。
`content.config.ts` 的 schema 强制 `summary` / `unknowns` / `questions` 三个
字段——写不出一句话总结的笔记无法通过构建。AI 生成后必须人工过目并至少改一处。

## 重构进度

- [x] Phase 0：Astro 骨架 + 首页移植（0 JS）
- [x] Phase 1：内容层 schema + 蒸馏 skill + garden/blog 列表与阅读页
- [x] Phase 2：Pagefind 全文搜索、`llms.txt` / `llms-full.txt` 生成、知识图谱（`/garden` 静态 SVG）
- [x] Phase 3：R3F 首页场景（`client:only` island）、`/projects` 作品页、`/cats` 相册（Astro `<Image>` + `<dialog>` lightbox）、字体迁移到 Astro Fonts API
- [ ] 收尾：部署（见下）+ `blog.streakingman.com` 301 重定向到 `/blog`（历史文章后续迁入 `content/blog/`）

> `pnpm build` 会依次执行 `astro build → pagefind --site dist → node scripts/gen-llms.mjs`。
> 搜索索引在构建后生成，因此本地验证搜索需 `pnpm build && pnpm preview`（`pnpm dev` 下搜索为空属正常）。

## 部署

纯静态站，产物为 `dist/`，无需 SSR 适配器。

**Vercel**：框架预设选 Astro；Build Command `pnpm build`，Output `dist`。
`pagefind` / `sharp` 为 devDependencies，会在构建时自动安装。

**Cloudflare Pages**：Build Command `pnpm build`，Output directory `dist`。

> 注意：`.npmrc` 将 registry 指向 npmmirror（国内加速）。在海外 CI（如 Vercel）上
> 若拉包变慢或失败，可在部署环境覆盖为官方 registry。

**内容与域名收敛**：知识库与博客统一在本仓库维护（`/garden`、`/blog`），不再依赖
外部博客。主站旧站仅单页 `/`，新站保留 `/` 并新增路由，无需内部映射。原博客域名
`blog.streakingman.com` 的历史文章后续迁入 `content/blog/`，域名本身在 DNS/托管层
做 301 重定向到 `https://streakingman.com/blog`。
