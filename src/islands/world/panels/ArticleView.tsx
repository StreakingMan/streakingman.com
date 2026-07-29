import { useEffect, useState } from "react";
import { fetchFragment } from "../content";

interface Props {
  kind: "blog" | "garden";
  slug: string;
  /** 来自 manifest 的元数据，用于渲染标题头 */
  meta?: { title: string; created?: string; tags?: string[] };
  onBack: () => void;
  /** 站内文章互链（博客 ↔ 知识库）在面板内打开 */
  onOpen: (kind: "blog" | "garden", slug: string) => void;
}

/** 文章阅读视图：fetch /frag/* 片段，注入 .prose，拦截站内链接 */
export default function ArticleView({ kind, slug, meta, onBack, onOpen }: Props) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setHtml(null);
    setError(false);
    fetchFragment(kind, slug)
      .then((h) => alive && setHtml(h))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [kind, slug]);

  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    const href = a.getAttribute("href") ?? "";
    const m = href.match(/^\/(blog|garden)\/([^/]+)\/?$/);
    if (m) {
      e.preventDefault();
      onOpen(m[1] as "blog" | "garden", m[2]);
    }
    // 外链与站内非文章链接保持默认行为
  };

  return (
    <div>
      <button
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1 text-sm text-white/50 transition-colors hover:text-orange-400"
      >
        ← 返回列表
      </button>
      {html === null && !error && <p className="py-8 text-center text-white/40">加载中…</p>}
      {error && <p className="py-8 text-center text-red-300/80">内容加载失败。</p>}
      {html !== null && (
        <article>
          {meta && (
            <header className="mb-6">
              <h1 className="text-2xl font-bold leading-snug text-white">{meta.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-white/40">
                {meta.created && <time>{new Date(meta.created).toLocaleDateString("zh-CN")}</time>}
                {meta.tags?.map((t) => (
                  <span key={t} className="rounded-full bg-white/10 px-2 py-0.5 text-white/60">
                    #{t}
                  </span>
                ))}
              </div>
            </header>
          )}
          {/* eslint-disable-next-line react/no-danger */}
          <div className="prose" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
        </article>
      )}
    </div>
  );
}
