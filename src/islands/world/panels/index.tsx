import { useState } from "react";
import config from "@/config";
import { photos } from "@/data/cats";
import { skills, skillSizeClasses } from "@/data/skills";

const imgSrc = (m: unknown) => (typeof m === "string" ? m : (m as { src: string }).src);

export function HomePanel() {
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <h1 className="mb-4 text-6xl font-bold tracking-tight">
        Streaking
        <span className="text-orange-500 drop-shadow-[0_0_18px_rgba(249,115,22,0.9)]">Man!</span>
      </h1>
      <p className="mb-8 max-w-md text-base leading-relaxed text-white/70">{config.slogan}</p>
      <div className="flex gap-4">
        <a
          href={config.social.github}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg bg-orange-500 px-6 py-2.5 font-medium text-white shadow-[0_0_24px_rgba(249,115,22,0.5)] transition-all hover:bg-orange-400"
        >
          GitHub
        </a>
        <a
          href={config.social.blog}
          className="rounded-lg border border-white/30 px-6 py-2.5 font-medium text-white/90 transition-all hover:border-orange-400 hover:text-orange-300"
        >
          博客
        </a>
      </div>
      {/* 技能词云（原首页技能模块并入主页面板） */}
      <div className="mt-8 flex max-w-lg flex-wrap items-center justify-center gap-2">
        {skills.map((s) => (
          <span
            key={s.name}
            className={`inline-block cursor-default rounded-full bg-gradient-to-r text-white transition-transform duration-300 hover:scale-110 ${skillSizeClasses[s.size]} ${s.color}`}
          >
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ProjectsPanel() {
  return (
    <div>
      <h2 className="mb-5 text-center text-2xl font-bold text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.6)]">
        开源项目
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {config.projects.map((p) => (
          <a
            key={p.name}
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group block rounded-xl border border-white/10 bg-white/5 p-4 transition-all hover:border-orange-500/50 hover:shadow-[0_0_24px_rgba(249,115,22,0.25)]"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="truncate font-semibold text-white/90 transition-colors group-hover:text-orange-400">
                {p.name}
              </span>
              {p.stars && <span className="shrink-0 text-sm font-medium text-yellow-400">★ {p.stars}</span>}
            </div>
            <p className="mb-2 line-clamp-2 text-sm text-white/55">{p.description}</p>
            <div className="flex flex-wrap gap-1.5">
              {p.tech.map((t) => (
                <span key={t} className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-white/70">
                  {t}
                </span>
              ))}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

export function DemoPanel() {
  return (
    <div>
      <h2 className="mb-5 text-center text-2xl font-bold text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.6)]">
        Live Demo
      </h2>
      <div className="grid grid-cols-2 gap-4">
        {config.livePreviewProjects.map((p) => (
          <a
            key={p.name}
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group block overflow-hidden rounded-xl border border-white/10 bg-white/5 transition-all hover:border-orange-500/50 hover:shadow-[0_0_24px_rgba(249,115,22,0.25)]"
          >
            <div className="relative h-[150px] overflow-hidden bg-black/40">
              <iframe
                src={p.url}
                title={p.name}
                className="pointer-events-none h-[300px] w-[600px] origin-top-left scale-[0.47] border-0"
                loading="lazy"
                sandbox="allow-scripts allow-same-origin"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                <span className="translate-y-2 rounded-md bg-white/90 px-3 py-1 text-sm font-medium text-black opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                  访问 ↗
                </span>
              </div>
            </div>
            <div className="p-2.5 text-sm font-medium text-white/90 transition-colors group-hover:text-orange-400">
              {p.name}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

export function CatsPanel() {
  const [full, setFull] = useState<{ src: string; name: string } | null>(null);
  return (
    <div>
      <h2 className="mb-5 text-center text-2xl font-bold text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.6)]">
        猫咪相册
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {photos.map((p) => {
          const src = imgSrc(p.src);
          return (
            <button
              key={src}
              onClick={() => setFull({ src, name: p.name })}
              className="group overflow-hidden rounded-xl border border-white/10 transition-all hover:border-orange-500/60"
            >
              <img src={src} alt={p.name} loading="lazy" className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            </button>
          );
        })}
      </div>
      {/* 放大查看：固定在屏幕层的 lightbox */}
      {full && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={() => setFull(null)}
        >
          <img src={full.src} alt={full.name} className="max-h-[88vh] max-w-[92vw] rounded-xl shadow-2xl" />
          <button className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-white text-black shadow-lg" aria-label="关闭">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
