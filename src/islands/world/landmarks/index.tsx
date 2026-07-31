import { Html, Sparkles } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Cat } from "../scene/Animals";
import { computeDayNight } from "../scene/dayNight";
import { clearOutline, outline } from "../scene/outline";
import Shadowed from "../scene/Shadowed";
import type { ModuleId } from "../types";

/** 陶艺色板：低饱和，颜色由光携带；发光点缀收敛为单一暖琥珀 */
const CLAY = {
  wall: "#e8dcc8",
  roof: "#b56b4c",
  wood: "#8a6b52",
  stone: "#9a8f85",
  dark: "#6b4f3a",
  glow: "#ffb257",
  sage: "#a8b598",
  sageDeep: "#8fa382",
} as const;

const wood = <meshStandardMaterial color={CLAY.wood} flatShading roughness={1} />;
const stone = <meshStandardMaterial color={CLAY.stone} flatShading roughness={1} />;

interface LampProps {
  position: [number, number, number];
  intensity: number;
  distance: number;
}

/**
 * 随昼夜调光的暖光源。地标里的灯原本是常亮的 —— 那是为"永远落日"的旧场景调的，
 * 换成真实日照后，白天会在草地上烧出一块黄斑。白天留一成底光维持窗口的存在感。
 */
function NightLamp({ position, intensity, distance }: LampProps) {
  const ref = useRef<THREE.PointLight>(null);
  useFrame(() => {
    if (ref.current) ref.current.intensity = intensity * (0.1 + computeDayNight().night * 0.9);
  });
  return <pointLight ref={ref} position={position} distance={distance} decay={1.6} color={CLAY.glow} />;
}

/** 博客：小木屋（暖窗 + 炊烟） */
function Cabin() {
  return (
    <group>
      <mesh position={[0, 1, 0]}><boxGeometry args={[3.2, 2, 2.8]} />{wood}</mesh>
      <mesh position={[0, 2.7, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[2.7, 1.6, 4]} />
        <meshStandardMaterial color={CLAY.roof} flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 0.8, 1.41]}><boxGeometry args={[0.7, 1.4, 0.06]} />
        <meshStandardMaterial color={CLAY.dark} flatShading />
      </mesh>
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 1.2, 1.41]}>
          <boxGeometry args={[0.55, 0.55, 0.06]} />
          <meshStandardMaterial color={CLAY.glow} emissive={CLAY.glow} emissiveIntensity={1.2} />
        </mesh>
      ))}
      <mesh position={[1, 3.1, -0.5]}><boxGeometry args={[0.4, 1.2, 0.4]} />{stone}</mesh>
      <Sparkles count={8} position={[1, 4.4, -0.5]} scale={[0.6, 1.8, 0.6]} size={4} speed={0.5} color="#d8cfc0" opacity={0.6} />
      <NightLamp position={[0, 1.4, 2.2]} intensity={8} distance={8} />
    </group>
  );
}

/** 知识库：梯田花园 + 暖光晶石 */
function Terraces() {
  const crystals = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    if (crystals.current) crystals.current.rotation.y += dt * 0.25;
  });
  const crystalDefs: [number, number, number, string][] = [
    [0, 2, 0, CLAY.glow],
    [1.6, 1.35, 0.8, "#ffd9a0"],
    [-1.8, 0.75, -0.6, "#ffcf8a"],
    [0.6, 0.75, -1.9, "#f4a988"],
  ];
  return (
    <group>
      {([3.2, 2.3, 1.4] as const).map((r, i) => (
        <mesh key={r} position={[0, 0.25 + i * 0.55, 0]}>
          <cylinderGeometry args={[r, r + 0.25, 0.5, 8]} />
          <meshStandardMaterial color={i % 2 ? CLAY.sage : CLAY.sageDeep} flatShading roughness={1} />
        </mesh>
      ))}
      <group ref={crystals}>
        {crystalDefs.map(([x, y, z, c], i) => (
          <mesh key={i} position={[x, y, z]} rotation={[0.3, i, 0.15]}>
            <octahedronGeometry args={[0.4, 0]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.3} flatShading />
          </mesh>
        ))}
      </group>
      <NightLamp position={[0, 2.4, 0]} intensity={10} distance={10} />
    </group>
  );
}

/** 开源项目：工坊（锻炉暖光） */
function Workshop() {
  return (
    <group>
      <mesh position={[0, 0.9, 0]}><boxGeometry args={[3, 1.8, 2.4]} />
        <meshStandardMaterial color={CLAY.stone} flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 2.1, 0]} rotation={[0, 0, 0.12]}><boxGeometry args={[3.6, 0.25, 3]} />
        <meshStandardMaterial color="#7a6f63" flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 0.75, 1.21]}><boxGeometry args={[1, 1, 0.06]} />
        <meshStandardMaterial color="#ff9a3d" emissive="#ff9a3d" emissiveIntensity={1.4} />
      </mesh>
      {/* 门旁铁砧 */}
      <mesh position={[1.8, 0.3, 1.2]}><cylinderGeometry args={[0.3, 0.36, 0.6, 6]} />{wood}</mesh>
      <mesh position={[1.8, 0.75, 1.2]}><boxGeometry args={[0.8, 0.3, 0.35]} />{stone}</mesh>
      <mesh position={[-1, 2.6, -0.6]}><boxGeometry args={[0.4, 1, 0.4]} />{stone}</mesh>
      <NightLamp position={[0, 1, 2]} intensity={10} distance={9} />
    </group>
  );
}

/** Live Demo：露天剧场（拱门 + 暖光幕布） */
function Stage() {
  return (
    <group>
      <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[2.8, 3.1, 0.4, 8]} />{stone}</mesh>
      {[-1.6, 1.6].map((x) => (
        <mesh key={x} position={[x, 1.5, -0.8]}><boxGeometry args={[0.35, 2.6, 0.35]} />
          <meshStandardMaterial color={CLAY.wood} flatShading roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 2.9, -0.8]}><boxGeometry args={[3.9, 0.35, 0.35]} />
        <meshStandardMaterial color={CLAY.wood} flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 1.7, -0.85]}>
        <planeGeometry args={[2.8, 1.7]} />
        <meshStandardMaterial color="#ffcf8a" emissive="#ffcf8a" emissiveIntensity={0.85} side={THREE.DoubleSide} />
      </mesh>
      <NightLamp position={[0, 1.8, 1]} intensity={8} distance={9} />
    </group>
  );
}

/** 猫咪：溪边草丘 + 猫爪印 + 两只低多边形猫（暖灰 & 赤陶） */
function Meadow() {
  return (
    <group>
      {/* 有厚度的草丘：与湖平面/地形垂直分离，避免共面 z-fighting */}
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[4, 4.5, 0.5, 12]} />
        <meshStandardMaterial color={CLAY.sage} flatShading roughness={1} />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[-3 + i * 1.4, 0.36, 2.6 - i * 0.5]} rotation={[-Math.PI / 2, 0, i * 0.4]}>
          <circleGeometry args={[0.16, 6]} />
          <meshStandardMaterial color="#7d9474" flatShading />
        </mesh>
      ))}
      <Cat position={[-0.9, 0.36, -0.3]} rotationY={0.5} color="#b0a89e" />
      <Cat position={[1, 0.36, 0.4]} rotationY={-0.9} color="#c47b5a" />
    </group>
  );
}

const STRUCTURES: Record<ModuleId, () => React.JSX.Element> = {
  blog: Cabin,
  garden: Terraces,
  projects: Workshop,
  demo: Stage,
  cats: Meadow,
};

interface LandmarkProps {
  id: ModuleId;
  label: string;
  pos: [number, number, number];
  docked: boolean;
  onEnter: (id: ModuleId) => void;
}

/**
 * 地标包装：建筑 + 悬停描边/名牌 + 点击进入；Shadowed 递归接入阴影。
 * 悬停反馈是后处理的外轮廓描边，不做缩放（缩放会顶穿邻近植被，也读起来像抖动）。
 */
export default function Landmark({ id, label, pos, docked, onEnter }: LandmarkProps) {
  const body = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const Structure = STRUCTURES[id];

  // 驻留时不高亮；卸载/驻留切换时收回自己的描边
  useEffect(() => {
    if (docked) clearOutline(body.current);
    return () => clearOutline(body.current);
  }, [docked]);

  return (
    <group position={pos}>
      <group
        ref={body}
        onClick={(e) => {
          e.stopPropagation();
          if (!docked) onEnter(id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          if (!docked) outline(body.current);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          clearOutline(body.current);
          document.body.style.cursor = "";
        }}
      >
        <Shadowed cast receive>
          <Structure />
        </Shadowed>
      </group>
      {/* 悬停名牌（驻留时隐藏，避免与面板抢戏） */}
      {hovered && !docked && (
        <Html center position={[0, 4.6, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-amber-300/40 bg-black/70 px-4 py-1.5 text-sm font-medium text-amber-100 shadow-[0_0_20px_rgba(255,178,87,0.35)] backdrop-blur">
            {label}
          </div>
        </Html>
      )}
    </group>
  );
}
