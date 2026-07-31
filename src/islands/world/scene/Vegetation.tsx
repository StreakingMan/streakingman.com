import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { dockView } from "../JourneyControls";
import { LANDMARKS, PROP_KEEPOUT, SIGN_VIEW_CORRIDOR } from "../types";
import { applyCanopySway, applyCloudShade } from "./atmosphere";
import { SIGN_AREA } from "./HollywoodSign";
import { inLake, terrainHeight, terrainSlope } from "./terrain";

/**
 * 实例化植被：阔叶树、针叶树、地表岩石、陡坡崖岩。近地的草交给 Grass 的草海。
 *
 * 阔叶与针叶混种是刻意的 —— 旧版全是锥体，读起来是一片圣诞树林；
 * BotW 的林相以宽阔圆冠为主，针叶只在高处点缀。这里六成阔叶、四成针叶。
 */

const BROADLEAF = ["#5f7f46", "#6e8f4e", "#527740"];
const CONIFER = ["#3f5c39", "#48693f"];
const AUTUMN = "#b8703f";

interface Spot {
  x: number;
  z: number;
  /** 着地高度。旧版所有物件固定摆在 y=0，边缘隆起处的树因此半埋在坡里 */
  y: number;
  s: number;
}

/** 点到线段的距离：用于判断散布点是否落在立牌通视走廊里 */
function distToSegment(x: number, z: number, [ax, az]: [number, number], [bx, bz]: [number, number]): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/**
 * 各地标的驻留机位（俯视投影）。相机停在地标朝谷心一侧 9.5 处 ——
 * 那圈位置正好落在树的散布环里，长一棵就等于点进模块后镜头怼在树干上。
 */
const DOCK_SPOTS = LANDMARKS.map((l) => {
  const { cam } = dockView(l.pos);
  return { x: cam.x, z: cam.z };
});

/** 随机散布点：避开地标、驻留机位、场景物件、谷心广场与湖，且不长在陡壁上 */
function scatter(count: number, rMin: number, rMax: number, seed: number, minGapToLandmark = 4.5): Spot[] {
  const spots: Spot[] = [];
  let attempts = 0;
  while (spots.length < count && attempts < count * 20) {
    attempts++;
    const a = Math.sin((attempts + seed) * 12.9898) * 43758.5453;
    const b = Math.sin((attempts + seed) * 78.233) * 12543.217;
    const angle = (a - Math.floor(a)) * Math.PI * 2;
    const r = rMin + (b - Math.floor(b)) * (rMax - rMin);
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    if (inLake(x, z, 2.5)) continue;
    if (Math.abs(x) < SIGN_AREA.x && z > SIGN_AREA.zMin && z < SIGN_AREA.zMax) continue; // 立牌
    if (LANDMARKS.some((l) => Math.hypot(x - l.pos[0], z - l.pos[2]) < minGapToLandmark)) continue;
    if (DOCK_SPOTS.some((d) => Math.hypot(x - d.x, z - d.z) < 4)) continue;
    if (PROP_KEEPOUT.some((k) => Math.hypot(x - k.x, z - k.z) < k.r)) continue; // 技能树 / GitHub 立牌
    if (terrainSlope(x, z) > 0.95) continue; // 陡壁留给露岩
    // 立牌通视走廊：视线更靠前的松树照样挡字
    const c = SIGN_VIEW_CORRIDOR;
    if (distToSegment(x, z, c.from, c.to) < c.halfWidth) continue;
    spots.push({ x, z, y: terrainHeight(x, z), s: 0.7 + (a * b - Math.floor(a * b)) * 0.8 });
  }
  return spots;
}

/** 崖岩：只长在陡坡上，把地形的岩色区域补出体积 */
function scatterCliffs(count: number, seed: number): Spot[] {
  const spots: Spot[] = [];
  let attempts = 0;
  while (spots.length < count && attempts < count * 40) {
    attempts++;
    const a = Math.sin((attempts + seed) * 12.9898) * 43758.5453;
    const b = Math.sin((attempts + seed) * 78.233) * 12543.217;
    const angle = (a - Math.floor(a)) * Math.PI * 2;
    const r = 24 + (b - Math.floor(b)) * 32;
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    if (terrainSlope(x, z) < 0.85) continue;
    if (Math.abs(x) < SIGN_AREA.x && z > SIGN_AREA.zMin && z < SIGN_AREA.zMax) continue;
    spots.push({ x, z, y: terrainHeight(x, z) - 0.25, s: 0.9 + (a * b - Math.floor(a * b)) * 1.4 });
  }
  return spots;
}

function useInstances(
  ref: React.RefObject<THREE.InstancedMesh | null>,
  spots: Spot[],
  matrixFor: (s: Spot, m: THREE.Matrix4) => void,
  colors?: string[]
) {
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    spots.forEach((s, i) => {
      matrixFor(s, m);
      mesh.setMatrixAt(i, m);
      if (colors) mesh.setColorAt(i, c.set(colors[i % colors.length]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [ref, spots, matrixFor, colors]);
}

/** 树冠材质：共用一套建法，只有色板与摆幅不同 */
function useCanopyMaterial(sway: number) {
  return useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
    applyCanopySway(mat, sway);
    return mat;
  }, [sway]);
}

export default function Vegetation() {
  const all = useMemo(() => scatter(84, 9, 44, 3.1), []);
  // 按序号切分，不重新采样 —— 两组树共用同一套落位判据与避让结果
  const broadSpots = useMemo(() => all.filter((_, i) => i % 5 < 3), [all]);
  const coniferSpots = useMemo(() => all.filter((_, i) => i % 5 >= 3), [all]);
  const rockSpots = useMemo(() => scatter(28, 6, 40, 7.7, 3.5), []);
  const cliffSpots = useMemo(() => scatterCliffs(34, 19.3), []);

  const broadTrunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyARef = useRef<THREE.InstancedMesh>(null);
  const canopyBRef = useRef<THREE.InstancedMesh>(null);
  const coniTrunkRef = useRef<THREE.InstancedMesh>(null);
  const coneARef = useRef<THREE.InstancedMesh>(null);
  const coneBRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const cliffRef = useRef<THREE.InstancedMesh>(null);

  const broadTrunkMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, s.y + 1.1 * s.s, s.z);
  }, []);
  const canopyAMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeRotationY(s.x * 3.7).scale(new THREE.Vector3(1.6 * s.s, 1.2 * s.s, 1.6 * s.s));
    m.setPosition(s.x, s.y + 2.9 * s.s, s.z);
  }, []);
  const canopyBMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeRotationY(s.z * 5.1).scale(new THREE.Vector3(1.05 * s.s, 0.85 * s.s, 1.05 * s.s));
    m.setPosition(s.x + 0.45 * s.s, s.y + 3.9 * s.s, s.z - 0.3 * s.s);
  }, []);

  const coniTrunkMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, s.y + 0.6 * s.s, s.z);
  }, []);
  const coneAMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, s.y + 2 * s.s, s.z);
  }, []);
  const coneBMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, s.y + 3.1 * s.s, s.z);
  }, []);

  const rockMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeRotationY(s.x * 7.3).scale(new THREE.Vector3(s.s, s.s * 0.7, s.s)).setPosition(s.x, s.y + 0.15, s.z);
  }, []);
  // 崖岩压扁拉长成板状，读起来是岩层而不是石球
  const cliffMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeRotationY(s.z * 4.9).scale(new THREE.Vector3(s.s * 1.7, s.s * 0.85, s.s * 1.1)).setPosition(s.x, s.y, s.z);
  }, []);

  // 秋色点缀收敛到 ~8%，只出现在阔叶
  const broadColors = useMemo(
    () => broadSpots.map((_, i) => (i % 12 === 0 ? AUTUMN : BROADLEAF[i % BROADLEAF.length])),
    [broadSpots]
  );
  const coniColors = useMemo(
    () => coniferSpots.map((_, i) => CONIFER[i % CONIFER.length]),
    [coniferSpots]
  );

  const canopyMat = useCanopyMaterial(0.014);
  const coneMat = useCanopyMaterial(0.009);

  // 岩石属于地面系，跟着草地一起被云影扫过；树冠不挂，否则读成脏斑
  const rockMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ color: "#8b8880", flatShading: true, roughness: 1 });
    applyCloudShade(mat);
    return mat;
  }, []);
  const cliffMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ color: "#7f7d76", flatShading: true, roughness: 1 });
    applyCloudShade(mat);
    return mat;
  }, []);

  useInstances(broadTrunkRef, broadSpots, broadTrunkMatrix);
  useInstances(canopyARef, broadSpots, canopyAMatrix, broadColors);
  useInstances(canopyBRef, broadSpots, canopyBMatrix, broadColors);
  useInstances(coniTrunkRef, coniferSpots, coniTrunkMatrix);
  useInstances(coneARef, coniferSpots, coneAMatrix, coniColors);
  useInstances(coneBRef, coniferSpots, coneBMatrix, coniColors);
  useInstances(rockRef, rockSpots, rockMatrix);
  useInstances(cliffRef, cliffSpots, cliffMatrix);

  return (
    <>
      {/* 阔叶：细高干 + 两团圆冠 */}
      <instancedMesh ref={broadTrunkRef} args={[undefined, undefined, broadSpots.length]} key={`bt${broadSpots.length}`} castShadow>
        <cylinderGeometry args={[0.15, 0.24, 2.2, 6]} />
        <meshStandardMaterial color="#7d6248" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={canopyARef} args={[undefined, canopyMat, broadSpots.length]} key={`ca${broadSpots.length}`} castShadow>
        <icosahedronGeometry args={[1, 1]} />
      </instancedMesh>
      <instancedMesh ref={canopyBRef} args={[undefined, canopyMat, broadSpots.length]} key={`cb${broadSpots.length}`} castShadow>
        <icosahedronGeometry args={[1, 1]} />
      </instancedMesh>

      {/* 针叶：保留锥体 —— 锥面本来就是平的，flatShading 在这里是正解 */}
      <instancedMesh ref={coniTrunkRef} args={[undefined, undefined, coniferSpots.length]} key={`ct${coniferSpots.length}`} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 1.4, 5]} />
        <meshStandardMaterial color="#8a6b52" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={coneARef} args={[undefined, coneMat, coniferSpots.length]} key={`na${coniferSpots.length}`} castShadow>
        <coneGeometry args={[1.2, 2.4, 6]} />
      </instancedMesh>
      <instancedMesh ref={coneBRef} args={[undefined, coneMat, coniferSpots.length]} key={`nb${coniferSpots.length}`} castShadow>
        <coneGeometry args={[0.85, 1.7, 6]} />
      </instancedMesh>

      <instancedMesh ref={rockRef} args={[undefined, rockMaterial, rockSpots.length]} key={`r${rockSpots.length}`} castShadow>
        <dodecahedronGeometry args={[0.5, 0]} />
      </instancedMesh>
      <instancedMesh ref={cliffRef} args={[undefined, cliffMaterial, cliffSpots.length]} key={`cl${cliffSpots.length}`} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
      </instancedMesh>
    </>
  );
}
