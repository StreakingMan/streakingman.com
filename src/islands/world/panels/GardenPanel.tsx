import { useEffect, useMemo, useState } from "react";
import { fetchManifest } from "../content";
import type { GardenMeta, Manifest } from "../types";
import ArticleView from "./ArticleView";

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });

interface PagefindResult {
  url: string;
  excerpt: string;
  meta: { title?: string };
}
interface Pagefind {
  search: (q: string) => Promise<{ results: { data: () => Promise<PagefindResult> }[] }>;
}

// Pagefind 是构建产物（dev 下不存在），动态加载失败则降级为标题/summary 过滤
const PAGEFIND_URL = "/pagefind/pagefind.js";
let pfPromise: Promise<Pagefind | null> | null = null;
function loadPagefind(): Promise<Pagefind | null> {
  if (!pfPromise) {
    // 变量形式的 specifier 让 Vite 跳过静态解析，原样打到浏览器
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore 构建期生成的模块，无类型声明
    pfPromise = import(/* @vite-ignore */ PAGEFIND_URL).catch(() => null);
  }
  return pfPromise;
}

/** 双链图谱：环形布局 + related 边，点击节点打开笔记 */
function MiniGraph({ notes, onOpen }: { notes: GardenMeta[]; onOpen: (slug: string) => void }) {
  const size = 320;
  const R = 128;
  const pos = useMemo(
    () =>
      new Map(
        notes.map((n, i) => {
          const a = (i / Math.max(notes.length, 1)) * Math.PI * 2 - Math.PI / 2;
          return [n.id, [size / 2 + Math.sin(a) * R, size / 2 + Math.cos(a) * R] as const];
        })
      ),
    [notes]
  );
  const edges = useMemo(
    () =>
      notes.flatMap((n) =>
        n.related.filter((r) => pos.has(r) && r > n.id).map((r) => [n.id, r] as const)
      ),
    [notes, pos]
  );

  if (notes.length === 0) return null;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[340px]">
      {edges.map(([a, b]) => {
        const pa = pos.get(a)!;
        const pb = pos.get(b)!;
        return <line key={`${a}-${b}`} x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} stroke="#a855f7" strokeOpacity={0.35} />;
      })}
      {notes.map((n) => {
        const p = pos.get(n.id)!;
        return (
          <g key={n.id} className="cursor-pointer" onClick={() => onOpen(n.id)}>
            <circle cx={p[0]} cy={p[1]} r={7} fill="#a855f7" fillOpacity={0.9} />
            <text x={p[0]} y={p[1] + 18} textAnchor="middle" fontSize={9} fill="rgba(255,255,255,0.7)">
              {n.title.length > 8 ? n.title.slice(0, 8) + "…" : n.title}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface Props {
  entry: string | null;
  onOpenEntry: (slug: string | null) => void;
  onOpen: (kind: "blog" | "garden", slug: string) => void;
}

export default function GardenPanel({ entry, onOpenEntry, onOpen }: Props) {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PagefindResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [showGraph, setShowGraph] = useState(false);

  useEffect(() => {
    fetchManifest()
      .then(setManifest)
      .catch(() => {});
  }, []);

  // 搜索（防抖）：Pagefind 可用走 Pagefind，否则标题/summary 过滤
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const pf = await loadPagefind();
      if (pf) {
        const res = await pf.search(q);
        setResults(await Promise.all(res.results.slice(0, 8).map((r) => r.data())));
      } else if (manifest) {
        const lower = q.toLowerCase();
        setResults(
          manifest.garden
            .filter((n) => n.title.toLowerCase().includes(lower) || n.summary.toLowerCase().includes(lower))
            .slice(0, 8)
            .map((n) => ({ url: `/garden/${n.id}/`, excerpt: n.summary, meta: { title: n.title } }))
        );
      }
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, manifest]);

  const notes = manifest?.garden ?? [];
  const allTags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags))], [notes]);
  const filtered = tag ? notes.filter((n) => n.tags.includes(tag)) : notes;

  const openByUrl = (url: string) => {
    const m = url.match(/^\/(blog|garden)\/([^/]+)\/?$/);
    if (m) onOpen(m[1] as "blog" | "garden", m[2]);
  };

  if (entry) {
    const meta = manifest?.garden.find((n) => n.id === entry);
    return (
      <ArticleView kind="garden" slug={entry} meta={meta} onBack={() => onOpenEntry(null)} onOpen={onOpen} />
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-bold text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.6)]">知识库</h2>
        <button
          onClick={() => setShowGraph((v) => !v)}
          className={`rounded-lg border px-3 py-1 text-sm transition-colors ${
            showGraph ? "border-purple-400/60 text-purple-300" : "border-white/15 text-white/50 hover:text-purple-300"
          }`}
        >
          {showGraph ? "列表" : "图谱"}
        </button>
      </div>

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜索笔记与博客…"
        className="mb-3 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-purple-400/60"
      />

      {query.trim() ? (
        <div className="space-y-2">
          {searching && <p className="py-4 text-center text-sm text-white/40">搜索中…</p>}
          {!searching && results?.length === 0 && <p className="py-4 text-center text-sm text-white/40">没有匹配结果。</p>}
          {!searching &&
            results?.map((r) => (
              <button
                key={r.url}
                onClick={() => openByUrl(r.url)}
                className="block w-full rounded-xl border border-white/10 bg-white/5 p-3 text-left transition-all hover:border-purple-400/50"
              >
                <div className="mb-1 text-sm font-semibold text-white/90">{r.meta.title ?? r.url}</div>
                {/* Pagefind excerpt 内含 <mark> 高亮 */}
                <div className="text-xs text-white/55 [&_mark]:bg-purple-500/40 [&_mark]:text-white" dangerouslySetInnerHTML={{ __html: r.excerpt }} />
              </button>
            ))}
        </div>
      ) : showGraph ? (
        <MiniGraph notes={notes} onOpen={onOpenEntry} />
      ) : (
        <>
          {allTags.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {allTags.map((t) => (
                <button
                  key={t}
                  onClick={() => setTag(tag === t ? null : t)}
                  className={`rounded-full px-2.5 py-0.5 text-xs transition-colors ${
                    tag === t ? "bg-purple-500/40 text-purple-200" : "bg-white/10 text-white/60 hover:bg-purple-500/20"
                  }`}
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
          {!manifest && <p className="py-8 text-center text-white/40">加载中…</p>}
          <ul className="space-y-3">
            {filtered.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => onOpenEntry(n.id)}
                  className="group block w-full rounded-xl border border-white/10 bg-white/5 p-4 text-left transition-all hover:border-purple-400/50 hover:shadow-[0_0_24px_rgba(168,85,247,0.2)]"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-white/90 transition-colors group-hover:text-purple-300">
                      {n.title}
                    </span>
                    <time className="shrink-0 text-xs text-white/40">{fmt(n.created)}</time>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-white/55">{n.summary}</p>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
