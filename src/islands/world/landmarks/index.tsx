import { Html, Sparkles } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef, useState } from "react";
import * as THREE from "three";
import { Cat } from "../scene/Animals";
import type { ModuleId } from "../types";

/** 通用材质片段 */
const wood = <meshStandardMaterial color="#78350f" flatShading roughness={1} />;
const stone = <meshStandardMaterial color="#57534e" flatShading roughness={1} />;

/** 主页：图腾石碑 + 悬浮水晶 */
function Totem() {
  const crystal = useRef<THREE.Mesh>(null);
  useFrame((state, dt) => {
    if (!crystal.current) return;
    crystal.current.rotation.y += dt * 0.8;
    crystal.current.position.y = 3.6 + Math.sin(state.clock.elapsedTime * 1.2) * 0.15;
  });
  return (
    <group>
      <mesh position={[0, 0.5, 0]}><boxGeometry args={[2.4, 1, 2.4]} />{stone}</mesh>
      <mesh position={[0, 1.4, 0]}><boxGeometry args={[1.8, 0.9, 1.8]} />{stone}</mesh>
      <mesh position={[0, 2.2, 0]}><boxGeometry args={[1.3, 0.8, 1.3]} />{stone}</mesh>
      <mesh ref={crystal} position={[0, 3.6, 0]}>
        <octahedronGeometry args={[0.55, 0]} />
        <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={1.6} flatShading />
      </mesh>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.2, 2.5, 32]} />
        <meshBasicMaterial color="#f97316" transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <pointLight position={[0, 3.6, 0]} intensity={12} distance={12} decay={1.6} color="#fb923c" />
    </group>
  );
}

/** 博客：小木屋（暖窗 + 炊烟） */
function Cabin() {
  return (
    <group>
      <mesh position={[0, 1, 0]}><boxGeometry args={[3.2, 2, 2.8]} />{wood}</mesh>
      <mesh position={[0, 2.7, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[2.7, 1.6, 4]} />
        <meshStandardMaterial color="#7f1d1d" flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 0.8, 1.41]}><boxGeometry args={[0.7, 1.4, 0.06]} />
        <meshStandardMaterial color="#451a03" flatShading />
      </mesh>
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 1.2, 1.41]}>
          <boxGeometry args={[0.55, 0.55, 0.06]} />
          <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.2} />
        </mesh>
      ))}
      <mesh position={[1, 3.1, -0.5]}><boxGeometry args={[0.4, 1.2, 0.4]} />{stone}</mesh>
      <Sparkles count={8} position={[1, 4.4, -0.5]} scale={[0.6, 1.8, 0.6]} size={4} speed={0.5} color="#a8a29e" opacity={0.6} />
      <pointLight position={[0, 1.4, 2.2]} intensity={8} distance={8} decay={1.6} color="#fbbf24" />
    </group>
  );
}

/** 知识库：梯田花园 + 发光水晶 */
function Terraces() {
  const crystals = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    if (crystals.current) crystals.current.rotation.y += dt * 0.25;
  });
  const crystalDefs: [number, number, number, string][] = [
    [0, 2, 0, "#a855f7"],
    [1.6, 1.35, 0.8, "#22d3ee"],
    [-1.8, 0.75, -0.6, "#c084fc"],
    [0.6, 0.75, -1.9, "#67e8f9"],
  ];
  return (
    <group>
      {([3.2, 2.3, 1.4] as const).map((r, i) => (
        <mesh key={r} position={[0, 0.25 + i * 0.55, 0]}>
          <cylinderGeometry args={[r, r + 0.25, 0.5, 8]} />
          <meshStandardMaterial color={i % 2 ? "#4d7c0f" : "#365314"} flatShading roughness={1} />
        </mesh>
      ))}
      <group ref={crystals}>
        {crystalDefs.map(([x, y, z, c], i) => (
          <mesh key={i} position={[x, y, z]} rotation={[0.3, i, 0.15]}>
            <octahedronGeometry args={[0.4, 0]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.4} flatShading />
          </mesh>
        ))}
      </group>
      <pointLight position={[0, 2.4, 0]} intensity={10} distance={10} decay={1.6} color="#a855f7" />
    </group>
  );
}

/** 开源项目：工坊（锻炉橙光） */
function Workshop() {
  return (
    <group>
      <mesh position={[0, 0.9, 0]}><boxGeometry args={[3, 1.8, 2.4]} />
        <meshStandardMaterial color="#44403c" flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 2.1, 0]} rotation={[0, 0, 0.12]}><boxGeometry args={[3.6, 0.25, 3]} />
        <meshStandardMaterial color="#292524" flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 0.75, 1.21]}><boxGeometry args={[1, 1, 0.06]} />
        <meshStandardMaterial color="#f97316" emissive="#ea580c" emissiveIntensity={1.5} />
      </mesh>
      {/* 门旁铁砧 */}
      <mesh position={[1.8, 0.3, 1.2]}><cylinderGeometry args={[0.3, 0.36, 0.6, 6]} />{wood}</mesh>
      <mesh position={[1.8, 0.75, 1.2]}><boxGeometry args={[0.8, 0.3, 0.35]} />{stone}</mesh>
      <mesh position={[-1, 2.6, -0.6]}><boxGeometry args={[0.4, 1, 0.4]} />{stone}</mesh>
      <pointLight position={[0, 1, 2]} intensity={10} distance={9} decay={1.6} color="#f97316" />
    </group>
  );
}

/** Live Demo：露天剧场（拱门 + 发光幕布） */
function Stage() {
  return (
    <group>
      <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[2.8, 3.1, 0.4, 8]} />{stone}</mesh>
      {[-1.6, 1.6].map((x) => (
        <mesh key={x} position={[x, 1.5, -0.8]}><boxGeometry args={[0.35, 2.6, 0.35]} />
          <meshStandardMaterial color="#b45309" flatShading roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 2.9, -0.8]}><boxGeometry args={[3.9, 0.35, 0.35]} />
        <meshStandardMaterial color="#b45309" flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 1.7, -0.85]}>
        <planeGeometry args={[2.8, 1.7]} />
        <meshStandardMaterial color="#0ea5e9" emissive="#0ea5e9" emissiveIntensity={0.9} side={THREE.DoubleSide} />
      </mesh>
      <pointLight position={[0, 1.8, 1]} intensity={8} distance={9} decay={1.6} color="#38bdf8" />
    </group>
  );
}

/** 猫咪：溪边草地 + 猫爪印 + 两只低多边形猫 */
function Meadow() {
  return (
    <group>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[4, 16]} />
        <meshStandardMaterial color="#65a30d" flatShading roughness={1} />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[-3 + i * 1.4, 0.1, 2.6 - i * 0.5]} rotation={[-Math.PI / 2, 0, i * 0.4]}>
          <circleGeometry args={[0.16, 6]} />
          <meshStandardMaterial color="#3f6212" flatShading />
        </mesh>
      ))}
      <Cat position={[-0.9, 0.1, -0.3]} rotationY={0.5} color="#9ca3af" />
      <Cat position={[1, 0.1, 0.4]} rotationY={-0.9} color="#f97316" />
    </group>
  );
}

const STRUCTURES: Record<ModuleId, () => React.JSX.Element> = {
  home: Totem,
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

/** 地标包装：建筑 + 悬停高亮/名牌 + 点击进入 */
export default function Landmark({ id, label, pos, docked, onEnter }: LandmarkProps) {
  const [hovered, setHovered] = useState(false);
  const Structure = STRUCTURES[id];

  return (
    <group position={pos}>
      <group
        scale={docked ? 1 : hovered ? 1.06 : 1}
        onClick={(e) => {
          e.stopPropagation();
          if (!docked) onEnter(id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "";
        }}
      >
        <Structure />
      </group>
      {/* 悬停名牌（驻留时隐藏，避免与面板抢戏） */}
      {hovered && !docked && (
        <Html center position={[0, 4.6, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-orange-400/40 bg-black/70 px-4 py-1.5 text-sm font-medium text-orange-200 shadow-[0_0_20px_rgba(249,115,22,0.35)] backdrop-blur">
            {label}
          </div>
        </Html>
      )}
    </group>
  );
}
