import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { applyCloudShade } from "./atmosphere";
import { computeDayNight } from "./dayNight";
import { TERRAIN_SEGMENTS, TERRAIN_SIZE, terrainHeight, terrainSlope } from "./terrain";

/**
 * BotW 的水是偏青的半透明体，靠折射色而不是靠自发光亮起来。
 *
 * 用 Physical 而不是 Standard，只为了 specularIntensity：日出/日落时太阳几乎贴地，
 * 掠射角下电介质的菲涅尔项会趋近 1，整条溪面变成镜子拉出一道白光带。
 * specularF90 压到 0.25 就把这个失控的边缘反射钳住，同时保留正常视角的水光。
 */
const WATER_MAT = {
  color: "#5f8f95",
  emissive: "#7fd0d8",
  emissiveIntensity: 0,
  metalness: 0,
  roughness: 0.65,
  specularIntensity: 0.25,
  transparent: true,
  opacity: 0.9,
} as const;

/**
 * 山谷地形。高程取自共享高程场（草海按同一套高度落位）。
 *
 * 相比旧版有两处关键变化：
 *   1. 去掉 flatShading。软阶 cel 打在 110 段的大三角板上会一格一个色阶，
 *      读起来是折纸而不是山坡；平滑法线 + 192 段之后起伏才连得起来。
 *   2. 着色从"按高度"改成"按坡度"。BotW 的规律是缓坡长草、陡壁露岩，
 *      只看高度的话山顶平台会被误判成岩石。
 */
function Terrain() {
  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cGrass = new THREE.Color("#93ad5f");
    const cGrassDeep = new THREE.Color("#6f8f4a");
    const cDirt = new THREE.Color("#9c8358");
    const cRock = new THREE.Color("#8b8880");
    const tmp = new THREE.Color();
    const rocky = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);

      const slope = terrainSlope(x, z);
      const jitter = (Math.sin(i * 127.1) * 0.5 + 0.5) * 0.14;
      // 草地本身随高度由亮转深，再按坡度盖上土/岩
      tmp.lerpColors(cGrass, cGrassDeep, THREE.MathUtils.clamp(h / 7 + jitter * 0.5, 0, 1));
      rocky.lerpColors(cDirt, cRock, THREE.MathUtils.clamp((slope - 0.6) / 0.8 + jitter, 0, 1));
      tmp.lerp(rocky, THREE.MathUtils.smoothstep(slope, 0.5, 1.05));

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  const material = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    applyCloudShade(mat);
    return mat;
  }, []);

  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/** 蜿蜒小溪：自远山流向前景湖，呼吸式微光 */
function Stream() {
  const matRef = useRef<THREE.MeshPhysicalMaterial>(null);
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

  // 呼吸式微光只在夜里出现：白天有太阳打亮水面，再叠自发光就是过曝
  useFrame((state) => {
    if (matRef.current) {
      const night = computeDayNight().night;
      matRef.current.emissiveIntensity = night * (0.12 + Math.sin(state.clock.elapsedTime * 1.4) * 0.05);
    }
  });

  return (
    <mesh geometry={geometry}>
      <meshPhysicalMaterial ref={matRef} {...WATER_MAT} />
    </mesh>
  );
}

/** 前景小湖 */
function Lake() {
  return (
    <mesh position={[0, 0.06, 30]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[7.5, 24]} />
      <meshPhysicalMaterial {...WATER_MAT} />
    </mesh>
  );
}

/**
 * 远山。旧版是一圈五边锥体 —— 那读起来是一排派对帽，因为锥体的轮廓线是直的，
 * 而山脊是连续起伏的折线。这里改成两道环形"山幕"：沿圆周取一串脊高，
 * 上下两排顶点连成带，顶边内收出一个受光的坡面。剪影由雾压成色块，够远就够了。
 */
function ridgeGeometry(
  radius: number,
  base: number,
  hMin: number,
  hMax: number,
  seed: number,
  crest: THREE.Color
): THREE.BufferGeometry {
  const SEG = 220;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  // 山脚压暗到接近地面色。山幕的下半截埋在地形里，但它钻出地面的那一线仍然可见 ——
  // 整条用亮色的话，这一线会沿着地平线发光，读起来像一排路灯。
  const foot = new THREE.Color("#5f6f66");

  const ridgeAt = (t: number) => {
    const a = t * Math.PI * 2;
    // 三层不同频率的正弦叠加：低频给山系走向，高频给峰脊碎形
    const n =
      Math.sin(a * 3 + seed) * 0.5 +
      Math.sin(a * 7.3 + seed * 2.1) * 0.3 +
      Math.sin(a * 17.7 + seed * 3.7) * 0.2;
    return { a, h: THREE.MathUtils.lerp(hMin, hMax, n * 0.5 + 0.5) };
  };

  for (let i = 0; i <= SEG; i++) {
    const { a, h } = ridgeAt(i / SEG);
    const rOuter = radius + Math.sin(a * 5.1 + seed) * 4;
    // 底边在外、脊线略微内收，于是有一道朝向谷心的受光坡
    positions.push(Math.sin(a) * rOuter, base, Math.cos(a) * rOuter);
    positions.push(Math.sin(a) * (rOuter - h * 0.35), base + h, Math.cos(a) * (rOuter - h * 0.35));
    colors.push(foot.r, foot.g, foot.b, crest.r, crest.g, crest.b);
  }
  for (let i = 0; i < SEG; i++) {
    const b = i * 2;
    indices.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 山幕基座要埋得够深、脊线要抬得够高。
 * 地形外缘隆起到 y≈9（叠上噪声可达 11），山幕若有一段脊只比它高一点点，
 * 就会沿地平线露出一串忽隐忽现的亮边 —— 读起来像一排路灯。
 * 底边压到 -5、最矮的脊也给到 18，保证整条轮廓线干净地浮在地形之上。
 */
function Mountains() {
  // 脊线色刻意调得很亮 —— 山幕朝谷心的那一面基本背光，只吃到环境光，
  // 按"正常"的山体色给会压成一堵黑墙；亮色才读得出被雾洗过的远景。
  // 蓝绿一侧：紫灰是黄昏插画的路子，BotW 的远景永远落在蓝绿。
  /*
    高度得压住。探索机位在 y=9、fov 42、略微俯视，画面里的天空只有地平线以上
    约 11°；山幕顶一旦超过 y≈20，整条天空带就被挡光，云层也就白做了。
    山脚发暗靠 ridgeGeometry 的纵向渐变兜住，不靠拔高来躲。
  */
  const near = useMemo(() => ridgeGeometry(56, -5, 12, 23, 1.3, new THREE.Color("#b3c6bd")), []);
  const far = useMemo(() => ridgeGeometry(74, -5, 17, 30, 4.2, new THREE.Color("#a4b8c4")), []);
  return (
    <>
      <mesh geometry={near}>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} flatShading roughness={1} />
      </mesh>
      <mesh geometry={far}>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} flatShading roughness={1} />
      </mesh>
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
