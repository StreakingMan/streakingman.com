# 自托管：阿里云 ECS

个人站从 Vercel 搬到阿里云 ECS（杭州，`8.136.213.19`，和 doodle-wars 的后台同一台机器）。
起因：域名重新备案，备案通过后阿里云会查「空壳网站」，主域名必须解析到阿里云的服务器。

## 怎么跑的

```
推 main ──► GitHub Actions（.github/workflows/deploy.yml）
             pnpm build → tar dist/ → ssh site-deploy@8.136.213.19 deploy <sha>
                                              │
                         /usr/local/bin/site-deploy（deploy/site-deploy.sh）
                         解到 /opt/site/streakingman.com/releases/<时间>-<sha>/，
                         校验有 index.html / 404.html，换 current 软链（原子），保留最近 5 个
                                              │
                         Caddy（doodle-wars 仓库 deploy/prod/ 管，服务器上 /opt/doodle）
                         整个站点目录只读挂进容器，root 指向 current
```

- **全自动**：推 main 即构建、部署，换软链立即生效，不用重启或 reload Caddy。
- **部署用户** `site-deploy`：不是 root；`authorized_keys`（root 所有、它改不了）里 `restrict,command="/usr/local/bin/site-deploy"`，
  这把密钥只能执行那个脚本（`deploy <sha>` / `rollback` / `list`），不能开 shell、不能转发端口。
  私钥在 GitHub 仓库的 Secret `SITE_DEPLOY_KEY`；服务器主机公钥钉在工作流里。
  SSH 只认密钥（`PasswordAuthentication no`），fail2ban 盯着 22 端口（10 分钟错 5 次封 1 小时）。
- **Caddy**（`doodle-wars/deploy/prod/Caddyfile` 末尾）：`streakingman.com` 走 `file_server` + zstd/gzip，
  `/_astro/*`（带内容哈希）缓存一年 `immutable`，其余每次回源校验；404 返回站点的 `/404.html`；
  `www.streakingman.com` 301 到主域名。容器内另有 `http://:8081` 同一份站点，备案期间用它验内容。
- **备案号**：`src/config.ts` 的 `icp`（ICP 备案，链接到 `https://beian.miit.gov.cn/`）与 `gongan`（公安联网备案，链接到 `beian.mps.gov.cn` 的查询页），各自空着不显示；填上后所有页面底部出现。

### 常用操作

```bash
# 回滚到上一个版本 / 看保留的版本（用 GitHub Secret 里那把私钥；或者 root 登录直接看目录）
ssh -i <site_deploy 私钥> site-deploy@8.136.213.19 rollback
ssh -i <site_deploy 私钥> site-deploy@8.136.213.19 list

# 在服务器上看当前部署的内容（不依赖域名解析和证书）
ssh -i ~/.ssh/doodle_aliyun root@8.136.213.19 'cd /opt/doodle && docker compose exec caddy wget -qO- http://127.0.0.1:8081/ | head -c 300'
```

改 `deploy/site-deploy.sh` 后要手动同步到服务器：

```bash
scp -i ~/.ssh/doodle_aliyun deploy/site-deploy.sh root@8.136.213.19:/usr/local/bin/site-deploy
```

## 备案通过后的切换清单（人工做一次）

> **进度（2026-12-09）**：1 ~ 3 已完成 —— 网站备案号 浙ICP备2026077549号-3；`@` 改 A `8.136.213.19`、`www` 改 CNAME `streakingman.com` 并启用；
> Caddy 拿到两张 Let's Encrypt 证书（restart 了一次让它立刻重试）。第 4 步也做了：Vercel 上 `streakingman-com` 项目移除了两个域名、断开了 Git（项目本身保留，留着 `streakingman-com.vercel.app` 上的旧版本），`vercel.json` 已删。**切换完成。**

备案审核期间（阿里云订单 2030894632625）按浙江管局要求，`@` 和 `www` 两条解析是**暂停**的，所以现在：
部署链路已经在跑、服务器上内容是最新的，但外网访问不到，Caddy 也拿不到这两个域名的证书（它会按退避策略一直重试）。

备案号下来后：

1. **阿里云云解析** `streakingman.com`：
   - 重新启用 `@`，改成 **A → `8.136.213.19`**（原来是 A `76.76.21.21`，Vercel）；
   - 重新启用 `www`，改成 **A → `8.136.213.19`**（或 CNAME → `streakingman.com`；原来是 CNAME `cname.vercel-dns.com`）。
2. **确认证书**：等几分钟，`curl -I https://streakingman.com`、`curl -I https://www.streakingman.com`（应 301 到主域名）。
   拿不到就看日志、让 Caddy 立刻重试：
   ```bash
   ssh -i ~/.ssh/doodle_aliyun root@8.136.213.19 'cd /opt/doodle && docker compose logs caddy --since 30m | grep -i streakingman.com | tail; docker compose restart caddy'
   ```
   （Caddy 失败后最多重试 30 天，备案拖得久可能已经放弃了，restart 一下就会重新申请。）
3. **填备案号**：`src/config.ts` 的 `icp` 填「浙ICP备xxxxxxxx号-1」这样的完整号，推 main，自动部署。
   去首页和任意一篇文章底部确认能看到、点得开工信部的网站。公安联网备案号（浙公网安备33010902005521号）填在 `gongan`，跟在 ICP 备案号后面。
4. **停掉 Vercel 上本站的生产部署**：Vercel 控制台里这个项目断开 Git 自动部署或删掉项目，移除 `streakingman.com` / `www` 两个域名；
   仓库里的 `vercel.json` 可以一起删。

### 不在这次范围：仍在 Vercel 的子域名

这些子域名还解析在 Vercel（2026-12-01 查的），备案只看主域名，暂时不动；以后要搬再说：

| 子域名 | 现在指向 |
| --- | --- |
| `blog.streakingman.com` | Vercel（博客已并入本站 `/blog`，可以考虑改成 Caddy 里 301 到 `streakingman.com/blog`） |
| `todo.streakingman.com` | Vercel |
| `texas.streakingman.com` | Vercel |
| `solvable-sheep-game.streakingman.com` | Vercel |
| `resume-editor.streakingman.com` | Vercel |

（`doodle-wars-api` / `doodle-wars-api-test` 已在这台 ECS 上，归 doodle-wars 仓库管。完整的记录以云解析控制台为准。）
