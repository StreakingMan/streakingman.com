import * as THREE from "three";

/**
 * 程序化生成的可平铺 FBM 噪声贴图。云层用它做形状，不引入任何外部资源
 * （站点的 3D 层刻意保持零素材依赖 —— 首屏不用等图）。
 *
 * 可平铺是硬要求：云壳是个球面，u 方向绕一圈回到自己。每个八度都用能整除
 * 贴图尺寸的格点周期，采样时按整数倍缩放 u，接缝才看不出来。
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** 单个八度：period×period 的随机格点，双线性 + smoothstep 插值，环绕取模 */
function octave(size: number, period: number, rand: () => number): Float32Array {
  const lattice = new Float32Array(period * period);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand();

  const out = new Float32Array(size * size);
  const cell = size / period;
  for (let y = 0; y < size; y++) {
    const gy = y / cell;
    const y0 = Math.floor(gy) % period;
    const y1 = (y0 + 1) % period;
    const fy = smoothstep(gy - Math.floor(gy));
    for (let x = 0; x < size; x++) {
      const gx = x / cell;
      const x0 = Math.floor(gx) % period;
      const x1 = (x0 + 1) % period;
      const fx = smoothstep(gx - Math.floor(gx));
      const a = lattice[y0 * period + x0];
      const b = lattice[y0 * period + x1];
      const c = lattice[y1 * period + x0];
      const d = lattice[y1 * period + x1];
      out[y * size + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  }
  return out;
}

let cached: THREE.DataTexture | null = null;

/** 单通道 FBM 贴图（256²，5 个八度）。全场共享一张，重复调用返回同一个实例 */
export function fbmTexture(): THREE.DataTexture {
  if (cached) return cached;

  const size = 256;
  const rand = mulberry32(0xc10d5a);
  const acc = new Float32Array(size * size);
  let norm = 0;
  for (let o = 0; o < 5; o++) {
    const period = 4 << o; // 4 8 16 32 64，都整除 256
    const amp = 0.5 ** o;
    const oct = octave(size, period, rand);
    for (let i = 0; i < acc.length; i++) acc[i] += oct[i] * amp;
    norm += amp;
  }

  const data = new Uint8Array(size * size);
  for (let i = 0; i < acc.length; i++) data[i] = Math.round((acc[i] / norm) * 255);

  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cached = tex;
  return tex;
}
