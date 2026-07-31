import { Center, Text3D } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { computeDayNight } from "./dayNight";
// @ts-ignore JSON 字模（three.js r185 同源 vendored，helvetiker bold）
import helvetiker from "@/assets/fonts/helvetiker_bold.typeface.json";

// 立牌区域（Vegetation 散布时避开，防止树木遮挡字母）
export const SIGN_AREA = { x: 16, zMin: -48, zMax: -36 };

// 立牌组位置：字母下沿 ≈ y 6.3，立在 terrain 压出的鞍部（y≈5.2）上，短柱接地
const GROUP_POS: [number, number, number] = [0, 8.3, -42];

interface TextBox {
  minX: number;
  maxX: number;
  minY: number;
}

/**
 * 好莱坞式立牌：后山上的 StreakingMan 大字。
 * 白天是哑光米白陶土质感；夜里像真实立牌一样被"泛光灯"点亮。
 * 底部按字母实测包围盒立支撑柱（真实立牌的钢架结构）。
 */
export default function HollywoodSign() {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const textRef = useRef<THREE.Group>(null);
  const [textBox, setTextBox] = useState<TextBox | null>(null);

  // 量出字母真实包围盒，立柱才能精确顶到字母下沿
  useLayoutEffect(() => {
    if (!textRef.current) return;
    const b = new THREE.Box3().setFromObject(textRef.current);
    setTextBox({ minX: b.min.x, maxX: b.max.x, minY: b.min.y - GROUP_POS[1] });
  }, []);

  // 立牌的字是品牌元素，不能被加浓后的大气雾洗成一片灰。
  // ATMO_LESS_FOG 让它只吃四成雾（见 atmosphere.ts 的 fog_fragment 补丁）。
  useLayoutEffect(() => {
    if (!mat.current) return;
    mat.current.defines = { ...mat.current.defines, ATMO_LESS_FOG: "" };
    mat.current.needsUpdate = true;
  }, []);

  useFrame(() => {
    if (!mat.current) return;
    const dn = computeDayNight();
    mat.current.emissiveIntensity = dn.night * 0.55;
  });

  const posts = textBox
    ? Array.from({ length: 7 }, (_, i) => {
        const x = textBox.minX + ((i + 0.5) / 7) * (textBox.maxX - textBox.minX);
        const topY = textBox.minY + 0.15; // 顶端略插入字母底部
        const h = 5; // 向下扎进地形（深度足够覆盖坡面起伏）
        return { x, y: topY - h / 2, h };
      })
    : [];

  return (
    <group position={GROUP_POS} rotation={[-0.06, 0, 0]}>
      <Center>
        <group ref={textRef}>
          <Text3D
            font={helvetiker}
            size={4.2}
            depth={1.4}
            curveSegments={3}
            bevelEnabled={false}
            castShadow
          >
            StreakingMan
            <meshStandardMaterial
              ref={mat}
              color="#f5f0e8"
              emissive="#fff3d6"
              emissiveIntensity={0}
              roughness={0.9}
              metalness={0}
            />
          </Text3D>
        </group>
      </Center>
      {posts.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, 0.6]} castShadow>
          <boxGeometry args={[0.3, p.h, 0.3]} />
          <meshStandardMaterial color="#57504a" flatShading roughness={1} />
        </mesh>
      ))}
    </group>
  );
}
