import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { LANDMARKS, PROP_KEEPOUT, SIGN_VIEW_CORRIDOR } from "../types";
import { SIGN_AREA } from "./HollywoodSign";

const GREENS = ["#8fa382", "#9db08c", "#7d9474"];
const AUTUMN = ["#c47b5a"];

interface Spot {
  x: number;
  z: number;
  s: number;
}

/** 点到线段的距离：用于判断散布点是否落在立牌通视走廊里 */
function distToSegment(x: number, z: number, [ax, az]: [number, number], [bx, bz]: [number, number]): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/** 随机散布点：避开地标、场景物件、谷心广场与湖 */
function scatter(
  count: number,
  rMin: number,
  rMax: number,
  seed: number,
  minGapToLandmark = 4.5,
  /** 物件避让圈的缩放：草丛可以贴近技能树/立牌，树与岩石不行 */
  propAvoid = 1
): Spot[] {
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
    if (Math.hypot(x, z - 30) < 11) continue; // 湖
    if (Math.abs(x) < SIGN_AREA.x && z > SIGN_AREA.zMin && z < SIGN_AREA.zMax) continue; // 立牌
    if (LANDMARKS.some((l) => Math.hypot(x - l.pos[0], z - l.pos[2]) < minGapToLandmark)) continue;
    if (PROP_KEEPOUT.some((k) => Math.hypot(x - k.x, z - k.z) < k.r * propAvoid)) continue; // 技能树 / GitHub 立牌
    // 立牌通视走廊（只挡高个子：草丛 propAvoid<1 时不参与）
    const c = SIGN_VIEW_CORRIDOR;
    if (propAvoid >= 1 && distToSegment(x, z, c.from, c.to) < c.halfWidth) continue;
    spots.push({ x, z, s: 0.7 + ((a * b) - Math.floor(a * b)) * 0.8 });
  }
  return spots;
}

function useInstances(ref: React.RefObject<THREE.InstancedMesh | null>, spots: Spot[], matrixFor: (s: Spot, m: THREE.Matrix4) => void, colors?: string[]) {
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

/** 实例化植被：树（干+两层冠）、岩石、草丛 */
export default function Vegetation() {
  const treeSpots = useMemo(() => scatter(80, 9, 44, 3.1), []);
  const rockSpots = useMemo(() => scatter(28, 6, 40, 7.7, 3.5), []);
  const grassSpots = useMemo(() => scatter(220, 4, 34, 11.3, 2.5, 0.4), []);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const fol1Ref = useRef<THREE.InstancedMesh>(null);
  const fol2Ref = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);

  const trunkMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, 0.6 * s.s, s.z);
  }, []);
  const fol1Matrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, 2 * s.s, s.z);
  }, []);
  const fol2Matrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeScale(s.s, s.s, s.s).setPosition(s.x, 3.1 * s.s, s.z);
  }, []);
  const rockMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeRotationY(s.x * 7.3).scale(new THREE.Vector3(s.s, s.s * 0.7, s.s)).setPosition(s.x, 0.15, s.z);
  }, []);
  const grassMatrix = useMemo(() => (s: Spot, m: THREE.Matrix4) => {
    m.makeRotationY(s.z * 13.1).scale(new THREE.Vector3(s.s, s.s, s.s)).setPosition(s.x, 0.2 * s.s, s.z);
  }, []);

  const foliageColors = useMemo(
    // 秋色点缀收敛到 ~8%
    () => treeSpots.map((_, i) => (i % 12 === 0 ? AUTUMN[0] : GREENS[i % GREENS.length])),
    [treeSpots]
  );

  useInstances(trunkRef, treeSpots, trunkMatrix);
  useInstances(fol1Ref, treeSpots, fol1Matrix, foliageColors);
  useInstances(fol2Ref, treeSpots, fol2Matrix, foliageColors);
  useInstances(rockRef, rockSpots, rockMatrix);
  useInstances(grassRef, grassSpots, grassMatrix);

  return (
    <>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, treeSpots.length]} key={`t${treeSpots.length}`} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 1.4, 5]} />
        <meshStandardMaterial color="#8a6b52" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={fol1Ref} args={[undefined, undefined, treeSpots.length]} key={`f1${treeSpots.length}`} castShadow>
        <coneGeometry args={[1.2, 2.4, 6]} />
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={fol2Ref} args={[undefined, undefined, treeSpots.length]} key={`f2${treeSpots.length}`} castShadow>
        <coneGeometry args={[0.85, 1.7, 6]} />
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={rockRef} args={[undefined, undefined, rockSpots.length]} key={`r${rockSpots.length}`} castShadow>
        <dodecahedronGeometry args={[0.5, 0]} />
        <meshStandardMaterial color="#9a8f85" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={grassRef} args={[undefined, undefined, grassSpots.length]} key={`g${grassSpots.length}`}>
        <coneGeometry args={[0.16, 0.55, 4]} />
        <meshStandardMaterial color="#a8b598" flatShading roughness={1} />
      </instancedMesh>
    </>
  );
}
