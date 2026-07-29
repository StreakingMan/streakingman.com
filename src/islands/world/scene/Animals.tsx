import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import Shadowed from "./Shadowed";

/** 低多边形飞鸟：振翅沿圆环航线绕场 */
function Bird({ radius, height, speed, phase }: { radius: number; height: number; speed: number; phase: number }) {
  const group = useRef<THREE.Group>(null);
  const wingL = useRef<THREE.Mesh>(null);
  const wingR = useRef<THREE.Mesh>(null);
  const next = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (!g) return;
    const a = t * speed + phase;
    g.position.set(Math.sin(a) * radius, height + Math.sin(t * 0.9 + phase) * 1.2, Math.cos(a) * radius);
    // 朝向下一个航点
    const a2 = a + 0.05;
    next.set(Math.sin(a2) * radius, g.position.y, Math.cos(a2) * radius);
    g.lookAt(next);
    const flap = Math.sin(t * 9 + phase) * 0.65;
    if (wingL.current) wingL.current.rotation.z = flap;
    if (wingR.current) wingR.current.rotation.z = -flap;
  });

  return (
    <group ref={group} scale={0.6}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.18, 0.9, 4]} />
        <meshStandardMaterial color="#3a352f" flatShading />
      </mesh>
      <mesh ref={wingL} position={[-0.5, 0, 0]}>
        <boxGeometry args={[1, 0.05, 0.4]} />
        <meshStandardMaterial color="#3a352f" flatShading />
      </mesh>
      <mesh ref={wingR} position={[0.5, 0, 0]}>
        <boxGeometry args={[1, 0.05, 0.4]} />
        <meshStandardMaterial color="#3a352f" flatShading />
      </mesh>
    </group>
  );
}

/** 溪边的鹿：静态低多边形拼件 + 缓慢点头 */
function Deer({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  const head = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (head.current) head.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.7) * 0.12;
  });
  const mat = <meshStandardMaterial color="#8a6b52" flatShading roughness={1} />;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 1.05, 0]}>{/* 身体 */}
        <boxGeometry args={[0.65, 0.65, 1.4]} />
        {mat}
      </mesh>
      {[-0.45, 0.45].map((z) =>
        [-0.22, 0.22].map((x) => (
          <mesh key={`${z}${x}`} position={[x, 0.35, z]}>{/* 腿 */}
            <cylinderGeometry args={[0.06, 0.05, 0.7, 4]} />
            {mat}
          </mesh>
        ))
      )}
      <group ref={head} position={[0, 1.5, 0.7]}>
        <mesh position={[0, 0.25, 0.1]} rotation={[0.4, 0, 0]}>{/* 颈 */}
          <boxGeometry args={[0.22, 0.7, 0.22]} />
          {mat}
        </mesh>
        <mesh position={[0, 0.62, 0.3]}>{/* 头 */}
          <boxGeometry args={[0.3, 0.28, 0.45]} />
          {mat}
        </mesh>
        {[-0.1, 0.1].map((x) => (
          <mesh key={x} position={[x, 0.85, 0.15]} rotation={[0, 0, x > 0 ? -0.4 : 0.4]}>{/* 角 */}
            <cylinderGeometry args={[0.02, 0.03, 0.4, 4]} />
            <meshStandardMaterial color="#d8cfc0" flatShading />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** 低多边形猫：坐姿，尾巴轻摆（雕猫灰 / 哦多茄橙） */
export function Cat({ position, rotationY = 0, color }: { position: [number, number, number]; rotationY?: number; color: string }) {
  const tail = useRef<THREE.Mesh>(null);
  const body = useRef<THREE.Group>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (tail.current) tail.current.rotation.y = Math.sin(t * 1.8) * 0.35;
    if (body.current) body.current.scale.y = 1 + Math.sin(t * 1.2) * 0.015; // 呼吸
  });
  return (
    <group ref={body} position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.42, 0]}>{/* 身体 */}
        <capsuleGeometry args={[0.3, 0.35, 4, 8]} />
        <meshStandardMaterial color={color} flatShading roughness={1} />
      </mesh>
      <mesh position={[0, 0.85, 0.08]}>{/* 头 */}
        <sphereGeometry args={[0.26, 8, 6]} />
        <meshStandardMaterial color={color} flatShading roughness={1} />
      </mesh>
      {[-0.12, 0.12].map((x) => (
        <mesh key={x} position={[x, 1.08, 0.08]}>{/* 耳 */}
          <coneGeometry args={[0.08, 0.16, 4]} />
          <meshStandardMaterial color={color} flatShading roughness={1} />
        </mesh>
      ))}
      <mesh ref={tail} position={[0, 0.3, -0.32]} rotation={[0.9, 0, 0]}>{/* 尾 */}
        <torusGeometry args={[0.28, 0.055, 6, 10, Math.PI * 0.9]} />
        <meshStandardMaterial color={color} flatShading roughness={1} />
      </mesh>
    </group>
  );
}

export default function Animals() {
  return (
    <>
      <Bird radius={26} height={19} speed={0.09} phase={0} />
      <Bird radius={32} height={23} speed={0.07} phase={2.1} />
      <Bird radius={22} height={16} speed={0.11} phase={4.4} />
      <Shadowed>
        <Deer position={[-4.5, 0, 5.5]} rotationY={0.8} />
        <Deer position={[5, 0, -4.5]} rotationY={-2.2} />
      </Shadowed>
    </>
  );
}
