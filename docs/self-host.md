# 部署：阿里云 ECS

推 `main` 就自动上线，不用管服务器。放在阿里云是因为域名备案：主域名必须解析到阿里云的服务器，不能搬回 Vercel。

```
推 main ──► GitHub Actions（.github/workflows/deploy.yml）
             pnpm build → 打包 dist/ → 传给服务器上的 site-deploy（deploy/site-deploy.sh）
                                              │
                         解到 releases/<时间>-<sha>/，校验有 index.html / 404.html，
                         换 current 软链（原子，立即生效），保留最近 5 个
                                              │
                         网关（Caddy）只读挂着站点目录，root 指向 current
```

- **部署密钥**在仓库的 Secret `SITE_DEPLOY_KEY`，只能跑 `site-deploy` 这一个脚本，开不了 shell。
- **缓存**：`/_astro/*`（文件名带内容哈希）缓存一年，其余每次回源校验；找不到的页面返回站点的 `/404.html`；`www` 301 到主域名。
  这些规则写在网关那边（`gateway` 项目，不在这个仓库），改了要去那边发布。
- **备案号**在 `src/config.ts` 的 `icp`（ICP 备案）与 `gongan`（公安备案），所有页面底部显示，留空就不显示。

## 回滚

服务器地址见 `deploy.yml` 的 `HOST`，密钥是 `SITE_DEPLOY_KEY` 那把：

```bash
ssh -i <部署密钥> site-deploy@<服务器> list       # 看保留的版本，* 是当前
ssh -i <部署密钥> site-deploy@<服务器> rollback   # 切回上一个版本
```

`deploy/site-deploy.sh` 不会随部署更新，改了要手动装到服务器上（命令在 `gateway` 项目的 README）。
