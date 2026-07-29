import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { SimplexNoise } from "three/examples/jsm/math/SimplexNoise.js";

const WATER_MAT = {
  color: "#6a8a9a",
  emissive: "#ffb257",
  emissiveIntensity: 0.08,
  metalness: 0.5,
  roughness: 0.25,
  transparent: true,
  opacity: 0.95,
} as const;

/** 噪声地形：中心盆地平坦，边缘隆起成山谷，顶点色 + flatShading 出低多边形感 */
function Terrain() {
  const geometry = useMemo(() => {
    const size = 130;
    const seg = 110;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const noise = new SimplexNoise();
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    // 陶艺三段色：沙 → 鼠尾草 → 岩灰（低饱和，颜色主要由光携带）
    const cSand = new THREE.Color("#cbb292");
    const cSage = new THREE.Color("#a8b598");
    const cDirt = new THREE.Color("#b59a7e");
    const cRock = new THREE.Color("#9a8f85");
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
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
      pos.setY(i, h);

      // 按高度上色 + 抖动
      const jitter = (Math.sin(i * 127.1) * 0.5 + 0.5) * 0.12;
      if (h < 0.9) tmp.lerpColors(cSand, cSage, jitter * 6);
      else if (h < 3.5) tmp.lerpColors(cSage, cDirt, Math.min(1, (h - 0.9) / 2.6) * 0.7 + jitter);
      else tmp.lerpColors(cDirt, cRock, Math.min(1, (h - 3.5) / 4) + jitter);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={1} metalness={0} />
    </mesh>
  );
}

/** 蜿蜒小溪：自远山流向前景湖，呼吸式微光 */
function Stream() {
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.16, -30),
      new THREE.Vector3(-3, 0.14, -18),
      new THREE.Vector3(3, 0.12, -8),
      new THREE.Vector3(-3, 0.1, 2),
      new THREE.Vector3(2, 0.09, 12),
      new THREE.Vector3(0, 0.07, 24.5),
    ]);
    const geo = new THREE.TubeGeometry(curve, 48, 0.7, 6, false);
    geo.scale(1, 0.28, 1);
    return geo;
  }, []);

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.emissiveIntensity = 0.14 + Math.sin(state.clock.elapsedTime * 1.4) * 0.06;
    }
  });

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial ref={matRef} {...WATER_MAT} />
    </mesh>
  );
}

/** 前景小湖 */
function Lake() {
  return (
    <mesh position={[0, 0.06, 30]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[7.5, 24]} />
      <meshStandardMaterial {...WATER_MAT} />
    </mesh>
  );
}

/** 两圈远山剪影，靠雾自然衰减 */
function Mountains() {
  const rings = useMemo(() => {
    const make = (count: number, rMin: number, rMax: number, hMin: number, hMax: number, seed: number) =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + Math.sin(i * 91.7 + seed) * 0.3;
        const r = rMin + (Math.sin(i * 47.3 + seed) * 0.5 + 0.5) * (rMax - rMin);
        return {
          pos: [Math.sin(a) * r, 0, Math.cos(a) * r] as [number, number, number],
          h: hMin + (Math.sin(i * 31.7 + seed * 2) * 0.5 + 0.5) * (hMax - hMin),
          r: 8 + (Math.sin(i * 17.9 + seed) * 0.5 + 0.5) * 7,
        };
      });
    return [
      { items: make(9, 50, 58, 12, 20, 1.3), color: "#8b7d8c" },
      { items: make(11, 64, 76, 18, 30, 4.2), color: "#6b5f73" },
    ];
  }, []);

  return (
    <>
      {rings.map((ring, ri) =>
        ring.items.map((m, i) => (
          <mesh key={`${ri}-${i}`} position={[m.pos[0], m.h / 2 - 1, m.pos[2]]}>
            <coneGeometry args={[m.r, m.h, 5]} />
            <meshStandardMaterial color={ring.color} flatShading roughness={1} />
          </mesh>
        ))
      )}
    </>
  );
}

export default function Valley() {
  return (
    <>
      <Terrain />
      <Stream />
      <Lake />
      <Mountains />
    </>
  );
}
