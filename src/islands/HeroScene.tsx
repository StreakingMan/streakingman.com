import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const PALETTE = ["#f97316", "#fb923c", "#fbbf24", "#f59e0b", "#ea580c"];
const KINDS = ["ico", "dodeca", "octa"] as const;
type Kind = (typeof KINDS)[number];

interface Item {
  kind: Kind;
  position: [number, number, number];
  scale: number;
  color: string;
  spin: number;
  floatSpeed: number;
  floatOffset: number;
  emissive: number;
}

function Geometry({ kind }: { kind: Kind }) {
  if (kind === "dodeca") return <dodecahedronGeometry args={[1, 0]} />;
  if (kind === "octa") return <octahedronGeometry args={[1, 0]} />;
  return <icosahedronGeometry args={[1, 0]} />;
}

function Shapes({ pointer }: { pointer: React.MutableRefObject<{ x: number; y: number }> }) {
  const group = useRef<THREE.Group>(null);
  const smooth = useRef({ x: 0, y: 0 });

  const items = useMemo<Item[]>(
    () =>
      Array.from({ length: 30 }, (_, i) => ({
        kind: KINDS[i % KINDS.length],
        position: [
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 7,
          (Math.random() - 0.5) * 5 - 1,
        ],
        scale: 0.26 + Math.random() * 0.6,
        color: PALETTE[i % PALETTE.length],
        spin: 0.15 + Math.random() * 0.5,
        floatSpeed: 0.25 + Math.random() * 0.5,
        floatOffset: Math.random() * Math.PI * 2,
        // 少部分自发光更强，配合 Bloom 形成辉光焦点
        emissive: Math.random() < 0.35 ? 0.9 : 0.25,
      })),
    []
  );

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (!g) return;
    // 平滑鼠标视差
    smooth.current.x = THREE.MathUtils.lerp(smooth.current.x, pointer.current.x, 0.04);
    smooth.current.y = THREE.MathUtils.lerp(smooth.current.y, pointer.current.y, 0.04);
    g.rotation.y = t * 0.04 + smooth.current.x * 0.4;
    g.rotation.x = smooth.current.y * 0.25;

    g.children.forEach((child, i) => {
      const it = items[i];
      if (!it) return;
      child.position.y = it.position[1] + Math.sin(t * it.floatSpeed + it.floatOffset) * 0.45;
      child.rotation.x += delta * it.spin * 0.4;
      child.rotation.z += delta * it.spin * 0.25;
    });
  });

  return (
    <group ref={group}>
      {items.map((it, i) => (
        <mesh key={i} position={it.position} scale={it.scale}>
          <Geometry kind={it.kind} />
          <meshStandardMaterial
            color={it.color}
            emissive={it.color}
            emissiveIntensity={it.emissive}
            metalness={0.9}
            roughness={0.22}
            flatShading
          />
        </mesh>
      ))}
    </group>
  );
}

// 绕场旋转的暖色光源，制造流动的高光
function OrbitingLight() {
  const ref = useRef<THREE.PointLight>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    ref.current?.position.set(Math.sin(t * 0.5) * 7, Math.cos(t * 0.4) * 4.5, 5);
  });
  return <pointLight ref={ref} intensity={45} distance={30} decay={1.4} color="#f97316" />;
}

export default function HeroScene() {
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0, 9], fov: 50 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      {/* 基础打光：低环境光 + 冷色补光拉出立体感 */}
      <ambientLight intensity={0.35} />
      <directionalLight position={[4, 6, 5]} intensity={1.3} color="#fff3e0" />
      <pointLight position={[-7, -3, 2]} intensity={30} distance={28} decay={1.4} color="#8b5cf6" />
      <OrbitingLight />

      {/* 自定义环境：金属表面反射出的柔光条，无需外部 HDR */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2} color="#ffffff" position={[0, 5, -6]} scale={[12, 6, 1]} />
        <Lightformer form="rect" intensity={3} color="#f97316" position={[-6, 1, 3]} scale={[3, 6, 1]} />
        <Lightformer form="rect" intensity={2.5} color="#a855f7" position={[6, -2, 2]} scale={[3, 5, 1]} />
        <Lightformer form="circle" intensity={2} color="#fbbf24" position={[0, -6, 4]} scale={[5, 5, 1]} />
      </Environment>

      <Shapes pointer={pointer} />

      {/* Bloom 辉光：只让高亮/自发光部分晕开 */}
      <EffectComposer>
        <Bloom
          mipmapBlur
          intensity={0.85}
          luminanceThreshold={0.55}
          luminanceSmoothing={0.25}
          radius={0.7}
        />
      </EffectComposer>
    </Canvas>
  );
}
