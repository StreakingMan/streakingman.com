import * as THREE from "three";
import { SimplexNoise } from "three/examples/jsm/math/SimplexNoise.js";
import { LANDMARKS } from "../types";

/**
 * 山谷高程场。地形网格、草海落位、树木与岩石的着地高度全部从这里取值。
 *
 * 必须是确定性的：SimplexNoise 默认拿 Math.random 初始化置换表，
 * 各处各自 new 一个的话，草会长在别人的山上；而且同一份地形每次刷新都不一样。
 */

/** mulberry32：小而稳的定种 PRNG */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noise = new SimplexNoise({ random: mulberry32(0x5eed1a) });

export const TERRAIN_SIZE = 130;
/** 110 段的三角板在软阶 cel 下会一格一个色阶；192 段（约 7.4 万三角）才读得成起伏 */
export const TERRAIN_SEGMENTS = 192;

/**
 * 地标基座：把建筑脚下压平。压平到 y=0 而不是当地高程，
 * 是为了让 types.ts 里那批 y=0 的布局常量（含 dockView 的机位推算）继续成立。
 */
const PAD_RADIUS = 4.0;
const PAD_FEATHER = 5.0;
const PADS = LANDMARKS.map((l) => ({ x: l.pos[0], z: l.pos[2] }));

/** 世界坐标 (x,z) 处的地面高度 */
export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  // 基础起伏 + 边缘环形隆起；中心 r<12 压平做广场/湖盆
  let h = noise.noise(x * 0.045, z * 0.045) * 1.6 + noise.noise(x * 0.13, z * 0.13) * 0.5;
  h *= THREE.MathUtils.smoothstep(r, 9, 20);
  h += THREE.MathUtils.smoothstep(r, 26, 52) * 9;

  // 湖盆（前景 z≈30 处下凹）
  const lakeDist = Math.hypot(x, z - 30);
  h -= THREE.MathUtils.smoothstep(9 - lakeDist, 0, 4) * 1.1;

  // 立牌鞍部（z≈-42）：压平一条带，让 Hollywood 立牌有平整的落脚处
  const signD = Math.max(Math.abs(x) - 16, Math.abs(z + 42) - 4, 0);
  h = THREE.MathUtils.lerp(h, 5.2, (1 - THREE.MathUtils.smoothstep(signD, 0, 6)) * 0.92);

  for (const p of PADS) {
    const d = Math.hypot(x - p.x, z - p.z);
    h = THREE.MathUtils.lerp(h, 0, 1 - THREE.MathUtils.smoothstep(d, PAD_RADIUS, PAD_RADIUS + PAD_FEATHER));
  }
  return h;
}

/** 坡度（0 = 平地，~1 = 45°）。用于岩石着色，以及"草不长在陡壁上"的落位判据 */
export function terrainSlope(x: number, z: number, eps = 0.7): number {
  const dx = terrainHeight(x + eps, z) - terrainHeight(x - eps, z);
  const dz = terrainHeight(x, z + eps) - terrainHeight(x, z - eps);
  return Math.hypot(dx, dz) / (2 * eps);
}

/** 湖面范围：草与树都不长进水里 */
const LAKE = { x: 0, z: 30, r: 8.5 } as const;

export const inLake = (x: number, z: number, margin = 0): boolean =>
  Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + margin;
