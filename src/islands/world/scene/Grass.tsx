import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GITHUB_SIGN_POS, LANDMARKS, SKILL_TREE_POS } from "../types";
import { ATMO_FRAG_HEADER, CLOUD, SHADE_ANCHOR, atmoTime } from "./atmosphere";
import { SIGN_AREA } from "./HollywoodSign";
import { inLake, terrainHeight, terrainSlope } from "./terrain";

/**
 * 草海。BotW 的地面质感几乎全由草叶承担 —— 有了它，地形本身的多边形感就退到背景里。
 *
 * 每片叶子 5 顶点 3 三角，实例化铺开。风场在顶点着色器里做，且必须施加在
 * instanceMatrix 之后、modelViewMatrix 之前 —— 那时坐标已经是世界空间，整片草才会
 * 朝同一个方向倒。放在局部空间做的话每片叶子朝各自的朝向摆，阵风会读成一地乱抖。
 *
 * 不投影：阴影深度 pass 走的是另一套顶点着色器，风位移进不去，影子会和叶子分家。
 * 接收阴影没问题，那走的是主材质。
 *
 * 草色在片元着色器里算，不走 instanceColor：大尺度噪声给出成片的深浅色块
 * （BotW 草原的底子就是这个），叠上每株的随机偏移和根部压暗。
 * 顺带绕开了 instanceColor 的一个坑 —— 它要求程序在 instanceColor 存在之后才编译，
 * 而这里的材质带 onBeforeCompile，时序不好保证，漏了就是一片纯白。
 */

const UP = new THREE.Vector3(0, 1, 0);

/** 落位半径：谷心广场留空，超过 46 就只剩几个像素了 */
const R_MIN = 3;
const R_MAX = 46;
/** 超过这个坡度算陡壁，露岩不长草 */
const MAX_SLOPE = 0.85;
// 0.13 宽 × 0.5 高的比例在驻留机位（相机 9.5 单位外）会读成一片碎片。
// 收窄到 0.10 并略微加高，密度不变但形态对了。
const BLADE_W = 0.10;

/** 线性空间的 vec3 字面量：Color 在开启色彩管理时已经存的是线性值 */
const glslColor = (hex: string) => {
  const c = new THREE.Color(hex);
  return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
};
const DEEP = glslColor("#4f7038");
const PALE = glslColor("#9dbb63");

/** 桌面/低端两档 */
function bladeBudget(): number {
  if (typeof navigator === "undefined") return 30000;
  if (typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches) return 24000;
  return (navigator.hardwareConcurrency ?? 4) >= 8 ? 90000 : 36000;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Blade {
  x: number;
  y: number;
  z: number;
  rot: number;
  h: number;
  tint: number;
}

/** 拒绝采样落位：避开水面、陡壁、立牌鞍部与各建筑的脚下 */
function scatterBlades(count: number): Blade[] {
  const rand = mulberry32(0x9a7c55);
  const out: Blade[] = [];
  let guard = count * 12;
  while (out.length < count && guard-- > 0) {
    const a = rand() * Math.PI * 2;
    // 半径取平方根分布，否则密度会朝内圈堆
    const r = Math.sqrt(rand() * (R_MAX * R_MAX - R_MIN * R_MIN) + R_MIN * R_MIN);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (inLake(x, z, 0.6)) continue;
    if (Math.abs(x) < SIGN_AREA.x && z > SIGN_AREA.zMin && z < SIGN_AREA.zMax) continue;
    if (terrainSlope(x, z) > MAX_SLOPE) continue;
    if (LANDMARKS.some((l) => Math.hypot(x - l.pos[0], z - l.pos[2]) < 2.8)) continue;
    if (Math.hypot(x - SKILL_TREE_POS[0], z - SKILL_TREE_POS[2]) < 1.6) continue;
    if (Math.hypot(x - GITHUB_SIGN_POS[0], z - GITHUB_SIGN_POS[2]) < 1.4) continue;
    out.push({ x, y: terrainHeight(x, z) - 0.04, z, rot: rand() * Math.PI, h: 0.38 + rand() * 0.38, tint: rand() });
  }
  return out;
}

/** 单位高度的叶片 + 每实例风相位。法线大幅朝上，让整片草像地面一样受光而不是一半发黑 */
function buildGeometry(blades: Blade[]): THREE.BufferGeometry {
  const w = BLADE_W;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-w / 2, 0, 0, w / 2, 0, 0, -w * 0.32, 0.55, 0, w * 0.32, 0.55, 0, 0, 1, 0],
      3
    )
  );
  const n = new THREE.Vector3(0, 0.9, 0.44).normalize();
  geo.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute([n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z], 3)
  );
  geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);

  const phases = new Float32Array(blades.length);
  blades.forEach((b, i) => (phases[i] = b.tint * Math.PI * 2));
  geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 1));

  // 叶子会被风推出原始包围盒；整片草总在视野里，直接关掉剔除
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), R_MAX + 6);
  return geo;
}

function buildMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  // 退出全局边缘光：叶片是细长片状，掠视角下 rim 恒满，整片草会镶白边
  mat.defines = { ATMO_NO_RIM: "" };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAtmoTime = atmoTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "void main() {",
        "attribute float aPhase;\nuniform float uAtmoTime;\nvarying float vBladeH;\nvarying float vBladeSeed;\nvarying vec3 vBladeWorld;\nvoid main() {\n\tvBladeH = position.y;\n\tvBladeSeed = fract( aPhase * 0.159155 );"
      )
      // project_vertex 原样重写，只为在 instanceMatrix 之后插入世界空间风场。
      // 草网格挂在原点且无变换，所以这一步的坐标就是世界坐标。
      // （原版还处理 USE_BATCHING，这里用不到 BatchedMesh，略去。）
      .replace(
        "#include <project_vertex>",
        /* glsl */ `
	vec4 mvPosition = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		mvPosition = instanceMatrix * mvPosition;
	#endif
	{
		// 弯曲量沿叶高取平方：根部钉住，越靠尖越软
		float bend = position.y * position.y;
		// 行波：相位随世界位置推移，阵风横扫过山谷而不是全场同步起落
		float gust = sin( dot( mvPosition.xz, vec2( 0.16, 0.11 ) ) - uAtmoTime * 1.3 + aPhase );
		float flutter = sin( uAtmoTime * 3.4 + aPhase * 3.0 );
		// 摆幅必须乘上这一株的实际高度：风是在世界空间施加的，而 bend 来自
		// 单位高度的局部坐标。不乘的话 0.5 高的叶子会横摆 0.6 个单位 —— 直接吹平。
		float bladeLen = length( instanceMatrix[ 1 ].xyz );
		float amp = bend * bladeLen * ( 0.30 + 0.22 * gust + 0.08 * flutter );
		mvPosition.xz += vec2( 0.82, 0.57 ) * amp;
		// 倒伏时压低一点，叶片长度看起来才守恒
		mvPosition.y -= bend * abs( amp ) * 0.35;
	}
	// 自己传世界坐标，不蹭雾的 vFogWorldPos —— 那条 varying 挂在 USE_FOG 下，
	// 一旦这个材质没启用雾，整段草色与云影就会被预处理静默跳过（表现为一片纯白）。
	// 草网格在原点且无变换，此刻的 mvPosition 就是世界坐标。
	vBladeWorld = mvPosition.xyz;
	mvPosition = modelViewMatrix * mvPosition;
	gl_Position = projectionMatrix * mvPosition;
`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${ATMO_FRAG_HEADER}\nvarying float vBladeH;\nvarying float vBladeSeed;\nvarying vec3 vBladeWorld;\nvoid main() {`
      )
      // 草没有高光。掠射角下电介质的 F90 会趋近 1，而叶尖几乎总是掠射角 ——
      // 于是每片叶子的上半截都被一层白色镜面反射盖住（和溪流那条白光带同一个病，
      // 只是这里 roughness=1 也挡不住）。MeshStandardMaterial 没有 specularIntensity
      // 可调，直接在光照结束后把镜面项清零最省事。
      .replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\n\treflectedLight.directSpecular = vec3( 0.0 );\n\treflectedLight.indirectSpecular = vec3( 0.0 );"
      )
      .replace(
        SHADE_ANCHOR,
        /* glsl */ `${SHADE_ANCHOR}
	{
		// 大尺度色块给出成片的深浅，每株再偏一点，最后压暗根部。
		// 变量名别叫 patch —— 那是 GLSL ES 3.00 的保留字，编译直接报 syntax error。
		float grassPatch = atmoNoise( vBladeWorld.xz * 0.055 );
		float grassT = clamp( grassPatch * 0.62 + vBladeSeed * 0.38, 0.0, 1.0 );
		diffuseColor.rgb *= mix( ${DEEP}, ${PALE}, grassT ) * mix( 0.55, 1.0, vBladeH );

		// 云影：和地形共用同一套噪声与飘移，接缝才对得上
		vec2 grassCp = vBladeWorld.xz * ${CLOUD.scale} + uAtmoTime * ${CLOUD.speed} * vec2( 0.014, 0.009 );
		float grassC = atmoNoise( grassCp ) * 0.65 + atmoNoise( grassCp * 2.3 ) * 0.35;
		diffuseColor.rgb *= mix( 1.0, ${CLOUD.depth}, smoothstep( 0.46, 0.78, grassC ) );
	}`
      );
  };
  return mat;
}

export default function Grass() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const blades = useMemo(() => scatterBlades(bladeBudget()), []);
  const geometry = useMemo(() => buildGeometry(blades), [blades]);
  const material = useMemo(buildMaterial, []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    blades.forEach((b, i) => {
      q.setFromAxisAngle(UP, b.rot);
      mesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q, s.set(1, b.h, 1)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [blades]);

  return (
    <instancedMesh
      ref={meshRef}
      key={blades.length}
      args={[geometry, material, blades.length]}
      receiveShadow
      frustumCulled={false}
    />
  );
}
