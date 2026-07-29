import * as THREE from "three";

/** 昼夜关键帧：按小时插值天空/雾/光照 */
interface Key {
  h: number;
  horizon: string;
  mid: string;
  zenith: string;
  fog: string;
  dirColor: string;
  dir: number; // 平行光强度
  hemi: number;
  amb: number;
}

const KEYS: Key[] = [
  { h: 0,    horizon: "#0b1026", mid: "#0d1230", zenith: "#05060f", fog: "#0b1026", dirColor: "#93c5fd", dir: 0.0,  hemi: 0.12, amb: 0.1  },
  { h: 5,    horizon: "#1a1440", mid: "#141238", zenith: "#070818", fog: "#1a1440", dirColor: "#93c5fd", dir: 0.05, hemi: 0.15, amb: 0.12 },
  { h: 6.5,  horizon: "#ff7e3d", mid: "#5b2a6e", zenith: "#1a1140", fog: "#4a2358", dirColor: "#fdba74", dir: 1.2,  hemi: 0.3,  amb: 0.2  }, // 日出
  { h: 9,    horizon: "#9ec5e8", mid: "#7fb2e5", zenith: "#3d7ac2", fog: "#a8c6e8", dirColor: "#fff7ed", dir: 2.4,  hemi: 0.6,  amb: 0.35 }, // 上午
  { h: 12,   horizon: "#bcd9f2", mid: "#8fc0ee", zenith: "#4a90d9", fog: "#bcd9f2", dirColor: "#ffffff", dir: 2.8,  hemi: 0.7,  amb: 0.4  }, // 正午
  { h: 16,   horizon: "#e8b083", mid: "#9a8fc9", zenith: "#3d5aa0", fog: "#c9a18f", dirColor: "#ffedd5", dir: 2.3,  hemi: 0.6,  amb: 0.35 }, // 下午
  { h: 18,   horizon: "#ff6b1a", mid: "#521b6e", zenith: "#140f38", fog: "#3b1d4f", dirColor: "#fb923c", dir: 1.6,  hemi: 0.45, amb: 0.28 }, // 日落
  { h: 19.5, horizon: "#2a1a4a", mid: "#1c1240", zenith: "#080818", fog: "#1c1238", dirColor: "#93c5fd", dir: 0.2,  hemi: 0.2,  amb: 0.15 }, // 余晖
  { h: 21,   horizon: "#0b1026", mid: "#0d1230", zenith: "#05060f", fog: "#0b1026", dirColor: "#93c5fd", dir: 0.0,  hemi: 0.12, amb: 0.1  },
  { h: 24,   horizon: "#0b1026", mid: "#0d1230", zenith: "#05060f", fog: "#0b1026", dirColor: "#93c5fd", dir: 0.0,  hemi: 0.12, amb: 0.1  },
];

export interface DayNight {
  horizon: THREE.Color;
  mid: THREE.Color;
  zenith: THREE.Color;
  fog: THREE.Color;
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
