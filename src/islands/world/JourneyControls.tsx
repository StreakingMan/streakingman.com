import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { EXPLORE_CAM, EXPLORE_TARGET } from "./types";

interface DockView {
  cam: THREE.Vector3;
  target: THREE.Vector3;
}

/** 驻留机位：相机停在地标靠谷心一侧，望向地标（背景是远山落日） */
export function dockView(pos: [number, number, number]): DockView {
  const p = new THREE.Vector3(...pos);
  const dir = p.clone().setY(0);
  if (dir.lengthSq() < 0.01) dir.set(0, 0, -1);
  dir.normalize();
  const cam = p.clone().addScaledVector(dir, -8.5);
  cam.y = 3.4;
  const target = p.clone();
  target.y = 1.8;
  return { cam, target };
}

const EXPLORE_VIEW: DockView = {
  cam: new THREE.Vector3(...EXPLORE_CAM),
  target: new THREE.Vector3(...EXPLORE_TARGET),
};

const FLIGHT_TIME = 1.5; // 秒
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Flight {
  t: number;
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
  lift: number;
}

interface Props {
  /** null = 探索层（环绕山谷）；否则飞向该机位并驻留 */
  view: DockView | null;
  onArrived: () => void;
}

/**
 * 巡游相机：探索层 OrbitControls 自由环绕；view 变化时沿弧线飞行
 * （easeInOutCubic + 中段抬升，无过冲、无 FOV 变化 —— 防晕），拖拽可打断。
 */
export default function JourneyControls({ view, onArrived }: Props) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const gl = useThree((s) => s.gl);
  const flight = useRef<Flight | null>(null);
  const prevView = useRef<DockView | null>(null);
  const arrivedCb = useRef(onArrived);
  arrivedCb.current = onArrived;

  const tmp = useMemo(() => ({ mid: new THREE.Vector3() }), []);

  // 用户按下即打断飞行，接管相机
  useEffect(() => {
    const el = gl.domElement;
    const cancel = () => {
      if (flight.current) {
        flight.current = null;
        if (controlsRef.current) controlsRef.current.enabled = true;
      }
    };
    el.addEventListener("pointerdown", cancel);
    el.addEventListener("wheel", cancel, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", cancel);
      el.removeEventListener("wheel", cancel);
    };
  }, [gl]);

  useFrame((state, dt) => {
    const controls = controlsRef.current;
    if (!controls) return;

    // view 变化 → 启动新一段飞行
    if (view !== prevView.current) {
      prevView.current = view;
      const to = view ?? EXPLORE_VIEW;
      const dist = state.camera.position.distanceTo(to.cam);
      flight.current = {
        t: 0,
        fromPos: state.camera.position.clone(),
        fromTarget: controls.target.clone(),
        toPos: to.cam.clone(),
        toTarget: to.target.clone(),
        lift: THREE.MathUtils.clamp(dist * 0.12, 0.8, 4.5),
      };
      controls.enabled = false;
    }

    const f = flight.current;
    if (f) {
      f.t = Math.min(1, f.t + dt / FLIGHT_TIME);
      const e = easeInOutCubic(f.t);
      state.camera.position.lerpVectors(f.fromPos, f.toPos, e);
      // 中段抬升形成弧线，避免贴地直穿
      state.camera.position.y += Math.sin(e * Math.PI) * f.lift;
      controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      controls.update();
      if (f.t >= 1) {
        flight.current = null;
        controls.enabled = true;
        // 按所在层调整操控范围
        const docked = prevView.current !== null;
        controls.minDistance = docked ? 4 : 12;
        controls.maxDistance = docked ? 18 : 48;
        arrivedCb.current();
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minDistance={12}
      maxDistance={48}
      minPolarAngle={0.35}
      maxPolarAngle={1.35}
      target={EXPLORE_TARGET}
    />
  );
}
