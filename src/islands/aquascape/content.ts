import type { Manifest } from "./types";

// 内容清单的获取与缓存：整站只取一次
let manifestPromise: Promise<Manifest> | null = null;

export function fetchManifest(): Promise<Manifest> {
  if (!manifestPromise) {
    manifestPromise = fetch("/content/manifest.json").then((r) => {
      if (!r.ok) throw new Error(`manifest ${r.status}`);
      return r.json();
    });
  }
  return manifestPromise;
}
