import * as THREE from "three";

/**
 * 昼夜关键帧：每个时段一个主导色相家族，颜色由"光"携带。
 * dir 为主光强度，hemi/amb 刻意压低（明暗法：主光方向感主导，阴影由天空色染冷）。
 */
interface Key {
  h: number;
  horizon: string;
  mid: string;
  zenith: string;
  fog: string;
  fogDensity: number; // FogExp2 密度：夜浓昼薄
  dirColor: string;
  dir: number;
  hemi: number;
  amb: number;
}

/**
 * BotW 配色的两条硬规则：
 *   1. 天空可以暖，雾不能跟着暖 —— 雾负责把远景压成冷的青蓝，
 *      暖天 × 冷远景的对比正是"辽阔"的来源。日落那一格尤其明显。
 *   2. 不引入紫。原先的陶艺色板靠紫灰做氛围，那是黄昏插画的路子；
 *      BotW 的中间调始终落在蓝绿一侧。
 * hemi/amb 相对旧值整体下调约四成：cel ramp 已经把背光面抬到 0.17，
 * 再叠原来的环境光会把地面洗白 —— 明暗对比是形体感的来源，不能靠填光抹平。
 */
const KEYS: Key[] = [
  // 午夜：深蓝，留一点绿以免发紫
  { h: 0,    horizon: "#1b2740", mid: "#101a30", zenith: "#060a16", fog: "#1e2c44", fogDensity: 0.0149, dirColor: "#a8c6f0", dir: 0.0,  hemi: 0.10, amb: 0.06 },
  { h: 5,    horizon: "#2e3c58", mid: "#1c2742", zenith: "#0b1120", fog: "#33415c", fogDensity: 0.0144,  dirColor: "#a8c6f0", dir: 0.06, hemi: 0.11, amb: 0.07 },
  // 日出：暖天 + 冷霾
  { h: 6.5,  horizon: "#ffcf9e", mid: "#b9c6d6", zenith: "#6f93bd", fog: "#bdb8b6", fogDensity: 0.0115, dirColor: "#ffd9a8", dir: 1.5,  hemi: 0.20, amb: 0.11 },
  // 上午：淡青
  { h: 9,    horizon: "#dbeaf2", mid: "#a9cbe2", zenith: "#5f95cc", fog: "#c2d8e0", fogDensity: 0.0082, dirColor: "#fff6e2", dir: 2.0,  hemi: 0.35, amb: 0.16 },
  // 正午：BotW 的标准天
  { h: 12,   horizon: "#d5e9f0", mid: "#9cc6e2", zenith: "#4f8ac9", fog: "#bcd6e0", fogDensity: 0.0072,  dirColor: "#ffffff", dir: 2.15, hemi: 0.38, amb: 0.17 },
  // 下午：天转暖，雾仍偏灰青
  { h: 16,   horizon: "#f0dfc0", mid: "#b9ccd8", zenith: "#5d8dc0", fog: "#cdd4cd", fogDensity: 0.0086, dirColor: "#ffeccb", dir: 1.95, hemi: 0.33, amb: 0.15 },
  // 日落：暖橙天 × 冷青远景
  { h: 18,   horizon: "#ffa863", mid: "#c2a493", zenith: "#4b5f8e", fog: "#b3a29c", fogDensity: 0.0115, dirColor: "#ffc07a", dir: 1.6,  hemi: 0.22, amb: 0.12 },
  // 蓝调时刻
  { h: 19.5, horizon: "#5c6480", mid: "#333f5e", zenith: "#111a30", fog: "#46536e", fogDensity: 0.0139, dirColor: "#a8c6f0", dir: 0.3,  hemi: 0.15, amb: 0.09 },
  { h: 21,   horizon: "#1b2740", mid: "#101a30", zenith: "#060a16", fog: "#1e2c44", fogDensity: 0.0149, dirColor: "#a8c6f0", dir: 0.0,  hemi: 0.10, amb: 0.06 },
  { h: 24,   horizon: "#1b2740", mid: "#101a30", zenith: "#060a16", fog: "#1e2c44", fogDensity: 0.0149, dirColor: "#a8c6f0", dir: 0.0,  hemi: 0.10, amb: 0.06 },
];

export interface DayNight {
  horizon: THREE.Color;
  mid: THREE.Color;
  zenith: THREE.Color;
  fog: THREE.Color;
  fogDensity: number;
  dirColor: THREE.Color;
  dir: number;
  hemi: number;
  amb: number;
  sunPos: THREE.Vector3;
  moonPos: THREE.Vector3;
  sunVisible: boolean;
  moonVisible: boolean;
  /** 太阳高度因子 0..1（正午最高） */
  sunHigh: number;
  /** 夜晚因子 0..1 */
  night: number;
}

// 共享单例：各组件在同一帧内读到一致的值（原地更新，避免分配）
const out: DayNight = {
  horizon: new THREE.Color(),
  mid: new THREE.Color(),
  zenith: new THREE.Color(),
  fog: new THREE.Color(),
  fogDensity: 0.012,
  dirColor: new THREE.Color(),
  dir: 0,
  hemi: 0,
  amb: 0,
  sunPos: new THREE.Vector3(),
  moonPos: new THREE.Vector3(),
  sunVisible: false,
  moonVisible: false,
  sunHigh: 0,
  night: 1,
};

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
const lerpKeyColor = (target: THREE.Color, a: string, b: string, t: number) =>
  target.copy(tmpA.set(a)).lerp(tmpB.set(b), t);

// 测试钩子：?hour=14 强制某个时刻（仅影响光照，不改系统时间）
const forcedHour = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("hour");
  return v === null ? null : Number(v);
})();

/** 场景时间。所有读昼夜的模块都必须走这里，否则 ?hour= 只会影响一部分画面 */
export function sceneNow(): Date {
  const d = new Date();
  if (forcedHour !== null) d.setHours(forcedHour, 0, 0, 0);
  return d;
}

/** 按当地时间计算昼夜状态（可传 date 覆盖用于测试） */
export function computeDayNight(date: Date = sceneNow()): DayNight {
  const h = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);

  lerpKeyColor(out.horizon, a.horizon, b.horizon, t);
  lerpKeyColor(out.mid, a.mid, b.mid, t);
  lerpKeyColor(out.zenith, a.zenith, b.zenith, t);
  lerpKeyColor(out.fog, a.fog, b.fog, t);
  lerpKeyColor(out.dirColor, a.dirColor, b.dirColor, t);
  out.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
  out.dir = THREE.MathUtils.lerp(a.dir, b.dir, t);
  out.hemi = THREE.MathUtils.lerp(a.hemi, b.hemi, t);
  out.amb = THREE.MathUtils.lerp(a.amb, b.amb, t);

  // 太阳轨道：6 点升起、18 点落下（夜间沉到地平线下）
  const sunTheta = ((h - 6) / 12) * Math.PI;
  out.sunPos.set(-Math.cos(sunTheta) * 100, Math.sin(sunTheta) * 70, -55);
  out.sunVisible = out.sunPos.y > -8;
  out.sunHigh = THREE.MathUtils.clamp(out.sunPos.y / 70, 0, 1);

  // 月亮轨道：18 点升起、次日 6 点落下，与太阳相对一侧
  const moonTheta = (((h - 18 + 24) % 24) / 12) * Math.PI;
  out.moonPos.set(Math.cos(moonTheta) * -100, Math.sin(moonTheta) * 55, 55);
  out.moonVisible = out.moonPos.y > -6;

  out.night = 1 - THREE.MathUtils.smoothstep(out.dir, 0.12, 1.0);
  return out;
}
