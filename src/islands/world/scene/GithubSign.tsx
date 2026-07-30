import { Center, Html, Text3D } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import config from "@/config";
import { GITHUB_SIGN_POS, GITHUB_SIGN_ROT_Y } from "../types";
import { clearOutline, outline } from "./outline";
import Shadowed from "./Shadowed";
import { buildGithubMark } from "./githubMark";
import { computeDayNight } from "./dayNight";
// @ts-ignore JSON 字模（与 Hollywood 立牌同一套 vendored helvetiker bold）
import helvetiker from "@/assets/fonts/helvetiker_bold.typeface.json";

const BOARD = { w: 3.6, h: 1.45, d: 0.16 };
const POST_H = 2.7;
const BOARD_Y = 2.45;
const TILT = -0.08; // 牌面轻微后仰，读起来像插在坡地上的路牌
const MARK_X = -1.15; // 官方标记居左，右侧留给刻字

const handle = config.social.github.replace(/^https?:\/\/(www\.)?github\.com\//, "");

/**
 * GitHub 立牌：木桩 + 牌面（官方 Invertocat 浮雕 + 刻字），点击跳转 GitHub 主页。
 * 白天是哑光陶土木色，夜里浮雕与刻字被牌前的小灯点亮（与 Hollywood 立牌同一套夜光逻辑）。
 */
export default function GithubSign() {
  const text = useRef<THREE.MeshStandardMaterial>(null);
  const sub = useRef<THREE.MeshStandardMaterial>(null);
  const mark = useRef<THREE.MeshStandardMaterial>(null);
  const lamp = useRef<THREE.PointLight>(null);
  const body = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  const markGeo = useMemo(() => buildGithubMark(0.95, 0.09), []);

  useEffect(() => () => clearOutline(body.current), []);

  useFrame(() => {
    const night = computeDayNight().night;
    const boost = hovered ? 0.45 : 0;
    if (text.current) text.current.emissiveIntensity = night * 0.75 + boost;
    if (mark.current) mark.current.emissiveIntensity = night * 0.55 + boost;
    // 小字靠"暗"读，自发光只给一点，否则会被牌面的夜光吞掉
    if (sub.current) sub.current.emissiveIntensity = night * 0.2 + boost * 0.4;
    if (lamp.current) lamp.current.intensity = 3 + night * 7 + (hovered ? 3 : 0);
  });

  // scale：立牌离默认机位约 30 单位，原尺寸下刻字太小读不出
  return (
    <group position={GITHUB_SIGN_POS} rotation={[0, GITHUB_SIGN_ROT_Y, 0]} scale={1.25}>
      {/* 悬停反馈是后处理外轮廓描边 + 刻字提亮，不缩放 */}
      <group
        ref={body}
        onClick={(e) => {
          e.stopPropagation();
          window.open(config.social.github, "_blank", "noopener,noreferrer");
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          outline(body.current);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          clearOutline(body.current);
          document.body.style.cursor = "";
        }}
      >
        <Shadowed cast receive>
          {/* 木桩：略微扎进地面 */}
          {[-1.25, 1.25].map((x) => (
            <mesh key={x} position={[x, POST_H / 2 - 0.15, 0]}>
              <boxGeometry args={[0.2, POST_H, 0.2]} />
              <meshStandardMaterial color="#7a6353" flatShading roughness={1} />
            </mesh>
          ))}
          {/* 桩底石堆，避免直接插进地面的假感 */}
          {[-1.25, 1.25].map((x) => (
            <mesh key={`s${x}`} position={[x, 0.12, 0.05]} rotation={[0, x, 0]}>
              <dodecahedronGeometry args={[0.32, 0]} />
              <meshStandardMaterial color="#9a8f85" flatShading roughness={1} />
            </mesh>
          ))}

          <group position={[0, BOARD_Y, 0]} rotation={[TILT, 0, 0]}>
            <mesh>
              <boxGeometry args={[BOARD.w, BOARD.h, BOARD.d]} />
              <meshStandardMaterial color="#e8dcc8" flatShading roughness={1} />
            </mesh>
            {/* 上下横木压边 */}
            {[BOARD.h / 2 - 0.07, -BOARD.h / 2 + 0.07].map((y) => (
              <mesh key={y} position={[0, y, 0.02]}>
                <boxGeometry args={[BOARD.w + 0.14, 0.14, BOARD.d + 0.04]} />
                <meshStandardMaterial color="#8a6b52" flatShading roughness={1} />
              </mesh>
            ))}

            {/* 官方 Invertocat：挤出成浮雕嵌在牌面上 */}
            <mesh geometry={markGeo} position={[MARK_X, 0.02, BOARD.d / 2 + 0.005]}>
              <meshStandardMaterial
                ref={mark}
                color="#3f3129"
                emissive="#ffd9a0"
                emissiveIntensity={0}
                roughness={0.8}
                metalness={0}
                side={THREE.DoubleSide}
                flatShading
              />
            </mesh>

            <group position={[0.62, 0.22, BOARD.d / 2 + 0.01]}>
              <Center disableZ>
                <Text3D font={helvetiker} size={0.46} depth={0.07} curveSegments={2} bevelEnabled={false}>
                  GitHub
                  <meshStandardMaterial
                    ref={text}
                    color="#5a4638"
                    emissive="#ffd9a0"
                    emissiveIntensity={0}
                    roughness={0.85}
                    metalness={0}
                  />
                </Text3D>
              </Center>
            </group>
            <group position={[0.62, -0.33, BOARD.d / 2 + 0.01]}>
              <Center disableZ>
                <Text3D font={helvetiker} size={0.22} depth={0.05} curveSegments={2} bevelEnabled={false}>
                  {handle}
                  <meshStandardMaterial
                    ref={sub}
                    color="#4a382c"
                    emissive="#ffd9a0"
                    emissiveIntensity={0}
                    roughness={0.9}
                    metalness={0}
                  />
                </Text3D>
              </Center>
            </group>
          </group>
        </Shadowed>
      </group>

      {/* 牌前小灯：夜里把刻字打亮 */}
      <pointLight ref={lamp} position={[0, BOARD_Y - 0.9, 1.1]} intensity={4} distance={7} decay={1.7} color="#ffb257" />

      {hovered && (
        <Html center position={[0, BOARD_Y + 1.5, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-amber-300/40 bg-black/70 px-4 py-1.5 text-sm font-medium text-amber-100 shadow-[0_0_20px_rgba(255,178,87,0.35)] backdrop-blur">
            github.com/{handle} ↗
          </div>
        </Html>
      )}
    </group>
  );
}
