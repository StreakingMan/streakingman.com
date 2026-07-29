import { useEffect, useState } from "react";
import { fetchManifest } from "../content";
import type { Manifest } from "../types";
import ArticleView from "./ArticleView";

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });

interface Props {
  entry: string | null;
  onOpenEntry: (slug: string | null) => void;
  onOpen: (kind: "blog" | "garden", slug: string) => void;
}

export default function BlogPanel({ entry, onOpenEntry, onOpen }: Props) {
  const [manifest, setManifest] = useState<Manifest | null>(null);

  useEffect(() => {
    fetchManifest()
      .then(setManifest)
      .catch(() => {});
  }, []);

  if (entry) {
    const meta = manifest?.blog.find((p) => p.id === entry);
    return (
      <ArticleView kind="blog" slug={entry} meta={meta} onBack={() => onOpenEntry(null)} onOpen={onOpen} />
    );
  }

  const posts = manifest?.blog ?? [];
  return (
    <div>
      <h2 className="mb-5 text-center text-2xl font-bold text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.6)]">
        博客
      </h2>
      {!manifest && <p className="py-8 text-center text-white/40">加载中…</p>}
      <ul className="space-y-3">
        {posts.map((p) => (
          <li key={p.id}>
            <button
              onClick={() => onOpenEntry(p.id)}
              className="group block w-full rounded-xl border border-white/10 bg-white/5 p-4 text-left transition-all hover:border-orange-500/50 hover:shadow-[0_0_24px_rgba(249,115,22,0.2)]"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-white/90 transition-colors group-hover:text-orange-400">
                  {p.title}
                </span>
                <time className="shrink-0 text-xs text-white/40">{fmt(p.created)}</time>
              </div>
              <p className="mt-1.5 line-clamp-2 text-sm text-white/55">{p.description}</p>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
