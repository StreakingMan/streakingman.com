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
  const cam = p.clone().addScaledVector(dir, -9.5);
  cam.y = 3.0;
  const target = p.clone();
  target.y = 1.8;
  return { cam, target };
}

const EXPLORE_VIEW: DockView = {
  cam: new THREE.Vector3(...EXPLORE_CAM),
  target: new THREE.Vector3(...EXPLORE_TARGET),
};

const LEG_TIME = 1.15; // 每段飞行时长（秒）：整体节奏放慢
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Leg {
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
  lift: number;
}

interface Flight {
  legs: Leg[];
  leg: number;
  t: number;
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
}

interface Props {
  /** null = 探索层（环绕山谷）；否则飞向该机位并驻留 */
  view: DockView | null;
  onArrived: () => void;
}

/**
 * 巡游相机：探索层 OrbitControls 自由环绕；view 变化时沿弧线飞行
 * （easeInOutCubic，无过冲、无 FOV 变化 —— 防晕），拖拽可打断。
 * 防越轴：起止视线方向夹角 > 60° 时，先拉升到谷心上空的高位枢纽点
 * （换向发生在俯瞰过渡中，读起来是摇臂镜头而非画面翻转），再俯冲到位。
 */
export default function JourneyControls({ view, onArrived }: Props) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const gl = useThree((s) => s.gl);
  const flight = useRef<Flight | null>(null);
  const prevView = useRef<DockView | null>(null);
  const arrivedCb = useRef(onArrived);
  arrivedCb.current = onArrived;

  const tmp = useMemo(() => ({ fromDir: new THREE.Vector3(), toDir: new THREE.Vector3(), mid: new THREE.Vector3() }), []);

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

    // view 变化 → 规划飞行路径（可能含高位枢纽点）
    if (view !== prevView.current) {
      prevView.current = view;
      const to = view ?? EXPLORE_VIEW;
      const legs: Leg[] = [];

      const fromDir = tmp.fromDir.copy(state.camera.position).setY(0);
      const toDir = tmp.toDir.copy(to.cam).setY(0);
      // 越轴判定：机位绕谷心的方位角差 > ~70° 时，先过高位枢纽点，
      // 让换向发生在俯瞰过渡中（摇臂镜头），而非画面原地翻转
      const azimuthDiff = (a: THREE.Vector3, b: THREE.Vector3) => {
        let d = Math.abs(Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z));
        if (d > Math.PI) d = Math.PI * 2 - d;
        return d;
      };
      if (fromDir.lengthSq() > 1 && toDir.lengthSq() > 1 && azimuthDiff(fromDir, toDir) > 1.2) {
        const mid = tmp.mid.copy(state.camera.position).add(to.cam).multiplyScalar(0.5);
        legs.push({
          toPos: new THREE.Vector3(
            mid.x * 0.35,
            Math.max(state.camera.position.y, to.cam.y) + 13,
            mid.z * 0.35
          ),
          toTarget: new THREE.Vector3(0, 1.5, 0),
          lift: 0,
        });
      }
      const dist = state.camera.position.distanceTo(to.cam);
      legs.push({
        toPos: to.cam.clone(),
        toTarget: to.target.clone(),
        lift: THREE.MathUtils.clamp(dist * 0.08, 0.5, 2.5),
      });

      flight.current = {
        legs,
        leg: 0,
        t: 0,
        fromPos: state.camera.position.clone(),
        fromTarget: controls.target.clone(),
      };
      controls.enabled = false;
    }

    const f = flight.current;
    if (f) {
      const leg = f.legs[f.leg];
      // dt 钳制：掉帧/切后台不会让飞行瞬间跳完（轨迹必须完整播放）
      f.t = Math.min(1, f.t + Math.min(dt, 0.05) / LEG_TIME);
      const e = easeInOutCubic(f.t);
      state.camera.position.lerpVectors(f.fromPos, leg.toPos, e);
      // 中段抬升形成弧线，避免贴地直穿
      state.camera.position.y += Math.sin(e * Math.PI) * leg.lift;
      controls.target.lerpVectors(f.fromTarget, leg.toTarget, e);
      controls.update();
      if (f.t >= 1) {
        if (f.leg < f.legs.length - 1) {
          // 进入下一段
          f.leg++;
          f.t = 0;
          f.fromPos.copy(state.camera.position);
          f.fromTarget.copy(controls.target);
        } else {
          flight.current = null;
          controls.enabled = true;
          // 按所在层调整操控范围
          const docked = prevView.current !== null;
          controls.minDistance = docked ? 4 : 12;
          controls.maxDistance = docked ? 18 : 48;
          arrivedCb.current();
        }
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.05}
      rotateSpeed={0.7}
      enablePan={false}
      minDistance={12}
      maxDistance={48}
      minPolarAngle={0.55}
      maxPolarAngle={1.42}
      target={EXPLORE_TARGET}
    />
  );
}
