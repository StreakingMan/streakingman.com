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

const KEYS: Key[] = [
  // 午夜：深靛蓝
  { h: 0,    horizon: "#141c33", mid: "#0e1428", zenith: "#05070f", fog: "#141c33", fogDensity: 0.0075, dirColor: "#93c5fd", dir: 0.0,  hemi: 0.1,  amb: 0.07 },
  { h: 5,    horizon: "#1c2040", mid: "#141834", zenith: "#070818", fog: "#1c2040", fogDensity: 0.0072, dirColor: "#93c5fd", dir: 0.05, hemi: 0.12, amb: 0.08 },
  // 日出：玫瑰金
  { h: 6.5,  horizon: "#f4a988", mid: "#d9818f", zenith: "#7a5a8c", fog: "#d9897e", fogDensity: 0.005,  dirColor: "#ffc98a", dir: 1.5,  hemi: 0.24, amb: 0.14 },
  // 上午：暖金转淡青
  { h: 9,    horizon: "#dce9ee", mid: "#aecfe4", zenith: "#6fa3d0", fog: "#c3d9e4", fogDensity: 0.0038, dirColor: "#fff3dd", dir: 2.2,  hemi: 0.5,  amb: 0.24 },
  // 正午：淡青
  { h: 12,   horizon: "#cfe4ee", mid: "#9fc6e0", zenith: "#5d97cc", fog: "#bcd4e2", fogDensity: 0.0035, dirColor: "#ffffff", dir: 2.4,  hemi: 0.55, amb: 0.26 },
  // 下午：暖沙
  { h: 16,   horizon: "#ecd3ac", mid: "#c9a98f", zenith: "#6f7fb0", fog: "#dfc39e", fogDensity: 0.0042, dirColor: "#ffe9c4", dir: 2.2,  hemi: 0.48, amb: 0.22 },
  // 日落：烧橙单色调
  { h: 18,   horizon: "#ff8a3d", mid: "#b5502e", zenith: "#4a2a3c", fog: "#c65f33", fogDensity: 0.0055, dirColor: "#ffab5e", dir: 1.9,  hemi: 0.28, amb: 0.16 },
  // 余晖：紫灰
  { h: 19.5, horizon: "#4a3060", mid: "#2c2148", zenith: "#0c0c20", fog: "#3a2a50", fogDensity: 0.0068, dirColor: "#93c5fd", dir: 0.25, hemi: 0.16, amb: 0.11 },
  { h: 21,   horizon: "#141c33", mid: "#0e1428", zenith: "#05070f", fog: "#141c33", fogDensity: 0.0075, dirColor: "#93c5fd", dir: 0.0,  hemi: 0.1,  amb: 0.07 },
  { h: 24,   horizon: "#141c33", mid: "#0e1428", zenith: "#05070f", fog: "#141c33", fogDensity: 0.0075, dirColor: "#93c5fd", dir: 0.0,  hemi: 0.1,  amb: 0.07 },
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
  fogDensity: 0.005,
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

/** 按当地时间计算昼夜状态（可传 date 覆盖用于测试） */
export function computeDayNight(date: Date = new Date()): DayNight {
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
