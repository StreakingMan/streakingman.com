#!/bin/bash
# 服务器上的部署入口（装在 /usr/local/bin/site-deploy，见 docs/self-host.md）。
# 部署用户 site-deploy 的 authorized_keys 用 command= 把这把密钥钉死在本脚本上：
# 不管客户端发什么命令，sshd 都只跑这个，原始命令放在 SSH_ORIGINAL_COMMAND 里。
#
#   tar -C dist -czf - . | ssh site-deploy@host deploy <git sha>   # 新版本：解到新目录，再原子切软链
#   ssh site-deploy@host rollback                                   # 切回上一个版本
#   ssh site-deploy@host list                                       # 列出保留的版本（* 是当前）
#
# 站点目录 /opt/site/streakingman.com：
#   releases/<时间>-<sha>/   每次部署一个目录，保留最近 KEEP 个
#   current -> releases/…    相对软链；Caddy 把整个目录只读挂进容器，root 指向 current
set -euo pipefail

ROOT=/opt/site/streakingman.com
KEEP=5
MAX_BYTES=$((200 * 1024 * 1024)) # 压缩包上限，防止误传把盘写满

cd "$ROOT"
read -r verb arg extra <<<"${SSH_ORIGINAL_COMMAND:-}"

die() {
  echo "site-deploy: $*" >&2
  exit 2
}

switch_to() {
  ln -sfn "releases/$1" .current.tmp
  mv -T .current.tmp current
}

current_release() {
  basename "$(readlink current 2>/dev/null || echo none)"
}

case "${verb:-}" in
deploy)
  [[ "${arg:-}" =~ ^[0-9a-f]{7,40}$ && -z "${extra:-}" ]] || die "用法：deploy <git sha>"
  rel="$(date +%Y%m%d-%H%M%S)-${arg:0:12}"
  tmp="releases/.incoming-$rel"
  mkdir -p "$tmp"
  trap 'rm -rf "$tmp"' EXIT
  head -c "$MAX_BYTES" | tar -xzf - -C "$tmp" --no-same-owner --no-same-permissions
  # 只要普通文件和目录：软链可能指出站点目录
  find "$tmp" -type l -delete
  [[ -f "$tmp/index.html" && -f "$tmp/404.html" ]] || die "包里没有 index.html / 404.html，不像一次完整的构建"
  chmod -R u=rwX,go=rX "$tmp"
  mv "$tmp" "releases/$rel"
  trap - EXIT
  switch_to "$rel"
  # 清理：按名字（时间）倒序保留 KEEP 个，当前版本永远保留
  cur="$(current_release)"
  ls -1 releases | grep -v '^\.' | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do
    [[ "$old" == "$cur" ]] || rm -rf "releases/$old"
  done
  echo "deployed $rel ($(du -sh "releases/$rel" | cut -f1))"
  ;;
rollback)
  cur="$(current_release)"
  prev="$(ls -1 releases | grep -v '^\.' | sort -r | grep -A1 -x "$cur" | sed -n 2p)"
  [[ -n "$prev" ]] || die "没有更早的版本可回滚"
  switch_to "$prev"
  echo "rolled back: $cur -> $prev"
  ;;
list)
  cur="$(current_release)"
  ls -1 releases | grep -v '^\.' | sort -r | while read -r r; do
    [[ "$r" == "$cur" ]] && echo "* $r" || echo "  $r"
  done
  ;;
*)
  die "只接受 deploy <sha> / rollback / list"
  ;;
esac
