import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

const COLORS = ["#f97316", "#fb923c", "#fbbf24", "#f59e0b"];

interface Item {
  position: [number, number, number];
  scale: number;
  color: string;
  speed: number;
  rotation: [number, number, number];
  floatOffset: number;
}

function Shapes() {
  const group = useRef<THREE.Group>(null);

  const items = useMemo<Item[]>(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        position: [
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 6.5,
          (Math.random() - 0.5) * 4,
        ],
        scale: 0.28 + Math.random() * 0.55,
        color: COLORS[i % COLORS.length],
        speed: 0.2 + Math.random() * 0.5,
        rotation: [Math.random() * Math.PI, Math.random() * Math.PI, 0],
        floatOffset: Math.random() * Math.PI * 2,
      })),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (!g) return;
    g.rotation.y = t * 0.045;
    g.children.forEach((child, i) => {
      const it = items[i];
      child.position.y = it.position[1] + Math.sin(t * it.speed + it.floatOffset) * 0.4;
      child.rotation.x += 0.003 * it.speed;
      child.rotation.z += 0.002 * it.speed;
    });
  });

  return (
    <group ref={group}>
      {items.map((it, i) => (
        <mesh key={i} position={it.position} scale={it.scale} rotation={it.rotation}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={it.color}
            flatShading
            roughness={0.45}
            metalness={0.1}
          />
        </mesh>
      ))}
    </group>
  );
}

export default function HeroScene() {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 0, 8], fov: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 5, 5]} intensity={1.2} />
      <directionalLight position={[-5, -3, 2]} intensity={0.4} color="#f97316" />
      <Shapes />
    </Canvas>
  );
}
