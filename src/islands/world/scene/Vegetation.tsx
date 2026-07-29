import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { LANDMARKS } from "../types";

const GREENS = ["#3f6212", "#4d7c0f", "#65a30d"];
const AUTUMN = ["#ea580c", "#f59e0b", "#fb923c"];

interface Spot {
  x: number;
  z: number;
  s: number;
}

/** 随机散布点：避开地标、谷心广场与湖 */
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
    if (Math.hypot(x, z - 27) < 10) continue; // 湖
    if (LANDMARKS.some((l) => Math.hypot(x - l.pos[0], z - l.pos[2]) < minGapToLandmark)) continue;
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
  const grassSpots = useMemo(() => scatter(220, 4, 34, 11.3, 2.5), []);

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
    () => treeSpots.map((_, i) => (i % 5 === 0 ? AUTUMN[i % AUTUMN.length] : GREENS[i % GREENS.length])),
    [treeSpots]
  );

  useInstances(trunkRef, treeSpots, trunkMatrix);
  useInstances(fol1Ref, treeSpots, fol1Matrix, foliageColors);
  useInstances(fol2Ref, treeSpots, fol2Matrix, foliageColors);
  useInstances(rockRef, rockSpots, rockMatrix);
  useInstances(grassRef, grassSpots, grassMatrix);

  return (
    <>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, treeSpots.length]} key={`t${treeSpots.length}`}>
        <cylinderGeometry args={[0.14, 0.22, 1.4, 5]} />
        <meshStandardMaterial color="#78350f" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={fol1Ref} args={[undefined, undefined, treeSpots.length]} key={`f1${treeSpots.length}`}>
        <coneGeometry args={[1.2, 2.4, 6]} />
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={fol2Ref} args={[undefined, undefined, treeSpots.length]} key={`f2${treeSpots.length}`}>
        <coneGeometry args={[0.85, 1.7, 6]} />
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={rockRef} args={[undefined, undefined, rockSpots.length]} key={`r${rockSpots.length}`}>
        <dodecahedronGeometry args={[0.5, 0]} />
        <meshStandardMaterial color="#78716c" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={grassRef} args={[undefined, undefined, grassSpots.length]} key={`g${grassSpots.length}`}>
        <coneGeometry args={[0.16, 0.55, 4]} />
        <meshStandardMaterial color="#65a30d" flatShading roughness={1} />
      </instancedMesh>
    </>
  );
}
