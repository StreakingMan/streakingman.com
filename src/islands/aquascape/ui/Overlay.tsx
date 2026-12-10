import { useEffect, useState } from "react";
import config, { gonganUrl } from "@/config";
import { fetchManifest } from "../content";
import type { Manifest } from "../types";

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });

const NAV = [
  { href: "/blog", label: "博客" },
  { href: "/garden", label: "知识库" },
  { href: "/projects", label: "项目" },
  { href: "/cats", label: "猫咪" },
];

/**
 * 首屏定版的 UI 层。
 *
 * 元素位置、尺寸、材质取自 Sylva 原页面（和 3D 场景同一份 MIT 文件），换成本站的内容。
 * 两张卡片一沉一浮 —— 文章卡沉在画布之下让苔藓披在它肩上，笔记卡浮在造景之上；
 * 一沉一浮，景深才出得来。这是原作的安排，不是两张都埋进造景里。
 *
 * 原作两张卡片各有一个照片窗口，一上一下、读法相反。这里没有配图，
 * 窗口改放摘要：深色底衬一段引文，构图节奏保持一致。
 */
export default function Overlay() {
  const [manifest, setManifest] = useState<Manifest | null>(null);

  useEffect(() => {
    fetchManifest()
      .then(setManifest)
      .catch(() => {});
  }, []);

  const post = manifest?.blog[0];
  const note = manifest?.garden[0];
  const stars = config.projects.reduce((n, p) => n + (p.stars ?? 0), 0);

  return (
    <div className="aq-ui">
      <div className="aq-frame">
        {/* 背景装饰：分栏线与幽灵水印，原作用来托住整个版面 */}
        <div className="aq-guides" aria-hidden="true">
          <i style={{ left: "calc(520 * var(--u))" }} />
          <i style={{ left: "calc(890 * var(--u))" }} />
          <i style={{ left: "calc(1237 * var(--u))" }} />
        </div>
        <div className="aq-ghost" aria-hidden="true">
          SM
        </div>

        <nav className="aq-dock" aria-label="站内导航">
          <div className="aq-dock__bar">
            <span className="aq-dock__item aq-dock__mark" aria-hidden="true">
              ✿
            </span>
            {NAV.map((n) => (
              <a key={n.href} className="aq-dock__item" href={n.href}>
                {n.label}
              </a>
            ))}
            <a
              className="aq-dock__item aq-dock__enter"
              href={config.social.github}
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>
        </nav>

        {/* 站名与 slogan 一律从 config 读，不在这里自作主张改写 */}
        <h1 className="aq-title">
          <span>{config.title.normal}</span>
          <span className="aq-title__accent">{config.title.highlight}</span>
        </h1>

        <p className="aq-lede">{config.slogan}</p>

        <a className="aq-cta" href="/garden">
          <span className="aq-cta__icon" aria-hidden="true">
            ☰
          </span>
          进知识库看看
        </a>

        <a className="aq-orb" href="/cats">
          猫咪相册
        </a>

        <dl className="aq-stat aq-stat--a">
          <span className="aq-stat__mark" aria-hidden="true">
            ✎
          </span>
          <div>
            <dt>文章</dt>
            <dd>{manifest ? `${manifest.blog.length} 篇` : "—"}</dd>
          </div>
        </dl>
        <dl className="aq-stat aq-stat--b">
          <span className="aq-stat__mark" aria-hidden="true">
            ✳
          </span>
          <div>
            <dt>知识笔记</dt>
            <dd>{manifest ? `${manifest.garden.length} 则` : "—"}</dd>
          </div>
        </dl>
        <dl className="aq-stat aq-stat--c">
          <span className="aq-stat__mark" aria-hidden="true">
            ★
          </span>
          <div>
            <dt>开源 Star</dt>
            <dd>{stars}</dd>
          </div>
        </dl>

        {/* 文章卡：窗口在上、文字在下 */}
        <article className="aq-card aq-card--post">
          <div className="aq-card__plate">
            <p>{post ? post.description : "加载中…"}</p>
          </div>
          <p className="aq-card__label">最新文章</p>
          <h2 className="aq-card__title">{post ? post.title : "—"}</h2>
          {post && <span className="aq-card__date">{fmt(post.created)}</span>}
          <a className="aq-card__knob" href={post ? `/blog/${post.id}` : "/blog"} aria-label="阅读全文">
            →
          </a>
        </article>

        {/* 笔记卡：文字在上、窗口在下 —— 和文章卡镜像 */}
        <article className="aq-card aq-card--note">
          <p className="aq-card__label">最新笔记</p>
          <h2 className="aq-card__title">{note ? note.title : "加载中…"}</h2>
          <div className="aq-card__plate">
            <p>{note ? note.summary : ""}</p>
          </div>
          <a className="aq-card__knob" href={note ? `/garden/${note.id}` : "/garden"} aria-label="查看笔记">
            →
          </a>
        </article>

        <p className="aq-sig">
          © StreakingMan
          {config.icp && (
            <>
              {" · "}
              <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">
                {config.icp}
              </a>
            </>
          )}
          {config.gongan && (
            <>
              {" · "}
              <a href={gonganUrl(config.gongan)} target="_blank" rel="noopener noreferrer">
                <img className="aq-sig__badge" src="/gongan.png" alt="" />
                {config.gongan}
              </a>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
