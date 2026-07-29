import type { Manifest } from "./types";

// 内容获取与缓存：manifest 一次，正文片段按 slug 缓存
let manifestPromise: Promise<Manifest> | null = null;
const fragCache = new Map<string, Promise<string>>();

export function fetchManifest(): Promise<Manifest> {
  if (!manifestPromise) {
    manifestPromise = fetch("/content/manifest.json").then((r) => {
      if (!r.ok) throw new Error(`manifest ${r.status}`);
      return r.json();
    });
  }
  return manifestPromise;
}

export function fetchFragment(kind: "blog" | "garden", slug: string): Promise<string> {
  const key = `${kind}/${slug}`;
  let p = fragCache.get(key);
  if (!p) {
    p = fetch(`/frag/${kind}/${slug}/`).then(async (r) => {
      if (!r.ok) {
        // dev/构建差异兜底：无尾斜杠再试一次
        const r2 = await fetch(`/frag/${kind}/${slug}`);
        if (!r2.ok) throw new Error(`frag ${key} ${r.status}`);
        return r2.text();
      }
      return r.text();
    });
    fragCache.set(key, p);
  }
  return p;
}
