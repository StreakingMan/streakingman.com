import { Billboard, Center, Text3D } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { LABEL_SIZE, LEAF_RADIUS, skills, type Skill, type SkillLevel } from "@/data/skills";
import { SKILL_TREE_POS } from "../types";
import { clearOutline, outline } from "./outline";
import Shadowed from "./Shadowed";
import { computeDayNight } from "./dayNight";
// @ts-ignore JSON 字模（与 Hollywood 立牌同一套 vendored helvetiker bold）
import helvetiker from "@/assets/fonts/helvetiker_bold.typeface.json";

const WOOD = "#8a6b52";
const WOOD_DARK = "#6b4f3a";
const GREENS = ["#8fa382", "#9db08c", "#7d9474"];
const GLOW = "#ffb257";

/**
 * 树冠按熟练度分层：越熟练越靠树冠上部，层间留出高差让标签天然错开；
 * 每层内方位角均分、层间再错开起始角，避免多个名字从同一机位叠成一团。
 */
const RINGS: Record<SkillLevel, { y: number; r: number; offset: number }> = {
  // 树冠整体压在远处 Hollywood 立牌的字母下沿以下（默认机位下 y≈7.6），避免标签压字
  5: { y: 6.15, r: 2.2, offset: 0.4 },
  4: { y: 5.3, r: 3.2, offset: 1.5 },
  3: { y: 4.6, r: 4.0, offset: 2.6 },
  2: { y: 3.8, r: 4.4, offset: 0.95 },
  1: { y: 3.2, r: 4.5, offset: 3.5 },
};

const UP = new THREE.Vector3(0, 1, 0);

interface BranchGeom {
  mid: THREE.Vector3;
  quaternion: THREE.Quaternion;
  len: number;
  r: number;
}

interface LeafGeom {
  skill: Skill;
  pos: THREE.Vector3;
  /** 标签外推位置（沿树冠径向朝外并抬高，避免被叶片挡住） */
  labelPos: THREE.Vector3;
  color: THREE.Color;
  /** 标签昼/夜两端色：白天靠深色压在浅色山谷上，夜里转暖白自发光 */
  labelDay: THREE.Color;
  labelNight: THREE.Color;
}

/** 树形与叶位在模块加载时算一次（skills 是静态数据） */
const { branches, leaves } = (() => {
  const branches: BranchGeom[] = [];
  const leaves: LeafGeom[] = [];
  const green = new THREE.Color();

  const levels = [5, 4, 3, 2, 1] as const;
  let i = 0;
  for (const level of levels) {
    const ring = RINGS[level];
    const group = skills.filter((s) => s.level === level);
    group.forEach((skill, k) => {
      const a = ring.offset + (k / group.length) * Math.PI * 2;
      // 同层内轻微高低/远近抖动：整圈太规整会像陈列架而不是树
      const wobble = Math.sin((i + 1) * 12.9898);
      const r = ring.r + wobble * 0.25;
      const pos = new THREE.Vector3(Math.sin(a) * r, ring.y + wobble * 0.22, Math.cos(a) * r);

      // 枝条：从树干（叶片下方一段）伸向叶片内侧
      const attachY = Math.max(1.5, pos.y - 1.4);
      const base = new THREE.Vector3(0, attachY, 0);
      const toLeaf = pos.clone().sub(base);
      const len = toLeaf.length() - LEAF_RADIUS[skill.level] * 0.5;
      const dir = toLeaf.clone().normalize();
      branches.push({
        mid: base.clone().addScaledVector(dir, len / 2),
        quaternion: new THREE.Quaternion().setFromUnitVectors(UP, dir),
        len,
        r: 0.1 + level * 0.012,
      });

      const radial = new THREE.Vector3(pos.x, 0, pos.z).normalize();
      const labelPos = pos
        .clone()
        .addScaledVector(radial, LEAF_RADIUS[skill.level] + 0.4)
        .addScaledVector(UP, LEAF_RADIUS[skill.level] * 0.6 + 0.32);

      // 叶色以林冠绿为底，混入 35% 品牌色：既有辨识度又不跳出陶艺色板
      green.set(GREENS[i % GREENS.length]);
      const brand = new THREE.Color(skill.hex);
      leaves.push({
        skill,
        pos,
        labelPos,
        color: green.clone().lerp(brand, 0.35),
        labelDay: brand.clone().lerp(new THREE.Color("#2e241c"), 0.6),
        labelNight: brand.clone().lerp(new THREE.Color("#fff6e6"), 0.55),
      });
      i++;
    });
  }

  return { branches, leaves };
})();

interface LeafProps {
  leaf: LeafGeom;
  onHover: (name: string | null) => void;
  /** 把材质交给树统一驱动夜间自发光（避免 15 个 useFrame） */
  registerMat: (mat: THREE.MeshStandardMaterial | null) => void;
}

/** 叶片：悬停走后处理外轮廓描边 + 自发光提亮，不做缩放 */
function Leaf({ leaf, onHover, registerMat }: LeafProps) {
  const r = LEAF_RADIUS[leaf.skill.level];
  const ref = useRef<THREE.Mesh>(null);

  useEffect(() => () => clearOutline(ref.current), []);

  return (
    <mesh
      ref={ref}
      position={leaf.pos}
      scale={[r, r * 0.8, r]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(leaf.skill.name);
        outline(ref.current);
      }}
      onPointerOut={() => {
        onHover(null);
        clearOutline(ref.current);
      }}
    >
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        ref={registerMat}
        color={leaf.color}
        emissive={leaf.color}
        emissiveIntensity={0.16}
        flatShading
        roughness={1}
      />
    </mesh>
  );
}

/**
 * 叶片标签：始终朝向相机；转到树冠背面时隐藏 ——
 * 否则前后两侧的名字会在屏幕上叠成一团。
 */
function LeafLabel({
  leaf,
  registerMat,
}: {
  leaf: LeafGeom;
  registerMat: (mat: THREE.MeshStandardMaterial | null) => void;
}) {
  const holder = useRef<THREE.Group>(null);
  const size = LABEL_SIZE[leaf.skill.level];
  // 叶片在树冠上的朝外方向 + 它的世界坐标（微摆幅度可忽略）
  const { radial, world } = useMemo(() => {
    const radial = new THREE.Vector3(leaf.pos.x, 0, leaf.pos.z).normalize();
    const world = new THREE.Vector3(...SKILL_TREE_POS).add(leaf.labelPos);
    return { radial, world };
  }, [leaf]);

  useFrame((state) => {
    if (!holder.current) return;
    const dx = state.camera.position.x - world.x;
    const dz = state.camera.position.z - world.z;
    const len = Math.hypot(dx, dz) || 1;
    holder.current.visible = (radial.x * dx + radial.z * dz) / len > -0.3;
  });

  return (
    <group ref={holder}>
      {/* 悬停时的强调只走亮度（见 SkillTree 的 useFrame），不缩放 */}
      <Billboard position={leaf.labelPos}>
        <Center>
          <Text3D font={helvetiker} size={size} depth={size * 0.14} curveSegments={2} bevelEnabled={false}>
            {leaf.skill.name}
            <meshStandardMaterial
              ref={registerMat}
              color={leaf.labelDay}
              emissive={leaf.labelNight}
              emissiveIntensity={0}
              roughness={0.85}
              metalness={0}
            />
          </Text3D>
        </Center>
      </Billboard>
    </group>
  );
}

/**
 * 谷心技能树：一片叶子就是一项技能。
 * 叶片大小与标签字号跟随熟练度（远看只读得出主力技能，走近认全）；
 * 树冠随风微摆，夜里由树下暖光把叶片点亮。
 */
export default function SkillTree() {
  const canopy = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.PointLight>(null);
  const leafMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const labelMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const hoveredRef = useRef<string | null>(null);
  hoveredRef.current = hovered;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (canopy.current) {
      // 以树基为枢轴的微摆：风感靠位移而非旋转速度
      canopy.current.rotation.z = Math.sin(t * 0.55) * 0.022;
      canopy.current.rotation.x = Math.sin(t * 0.42 + 1.3) * 0.016;
    }
    const night = computeDayNight().night;
    // 夜灯只在夜里点：白天留常亮项会在草地上烧出一块热斑
    if (lamp.current) lamp.current.intensity = night * 15;
    // 夜里叶片自己带一点光，否则整棵树塌成黑影
    const base = 0.12 + night * 0.4;
    leafMats.current.forEach((m, i) => {
      if (m) m.emissiveIntensity = hoveredRef.current === leaves[i].skill.name ? 0.9 : base;
    });
    // 标签：白天深色压在浅色山谷上，夜里转暖白并自发光
    labelMats.current.forEach((m, i) => {
      if (!m) return;
      const leaf = leaves[i];
      m.color.copy(leaf.labelDay).lerp(leaf.labelNight, night);
      m.emissiveIntensity = hoveredRef.current === leaf.skill.name ? 0.9 : night * 0.5;
    });
  });

  return (
    <group position={SKILL_TREE_POS}>
      <Shadowed cast receive>
        {/* 树干：四段收分，低多边形；顶端接到 5 级技能所在的树冠层 */}
        <mesh position={[0, 0.95, 0]}>
          <cylinderGeometry args={[0.62, 0.92, 1.9, 6]} />
          <meshStandardMaterial color={WOOD} flatShading roughness={1} />
        </mesh>
        <mesh position={[0, 2.75, 0]} rotation={[0, 0.5, 0.025]}>
          <cylinderGeometry args={[0.46, 0.62, 1.8, 6]} />
          <meshStandardMaterial color={WOOD} flatShading roughness={1} />
        </mesh>
        <mesh position={[0, 4.35, 0]} rotation={[0, 1.1, -0.035]}>
          <cylinderGeometry args={[0.32, 0.46, 1.6, 6]} />
          <meshStandardMaterial color={WOOD} flatShading roughness={1} />
        </mesh>
        <mesh position={[0, 5.8, 0]} rotation={[0, 1.7, 0.04]}>
          <cylinderGeometry args={[0.16, 0.32, 1.5, 6]} />
          <meshStandardMaterial color={WOOD} flatShading roughness={1} />
        </mesh>
        {/* 板根：向外撑开的小锥体 */}
        {Array.from({ length: 5 }, (_, i) => {
          const a = (i / 5) * Math.PI * 2 + 0.4;
          return (
            <mesh
              key={i}
              position={[Math.sin(a) * 0.7, 0.3, Math.cos(a) * 0.7]}
              rotation={[Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5]}
            >
              <coneGeometry args={[0.32, 1, 4]} />
              <meshStandardMaterial color={WOOD_DARK} flatShading roughness={1} />
            </mesh>
          );
        })}
      </Shadowed>

      <group ref={canopy}>
        <Shadowed cast>
          {branches.map((b, i) => (
            <mesh key={i} position={b.mid} quaternion={b.quaternion}>
              <cylinderGeometry args={[b.r * 0.6, b.r, b.len, 5]} />
              <meshStandardMaterial color={WOOD} flatShading roughness={1} />
            </mesh>
          ))}
          {leaves.map((leaf, i) => (
            <Leaf
              key={leaf.skill.name}
              leaf={leaf}
              onHover={setHovered}
              registerMat={(m) => {
                leafMats.current[i] = m;
              }}
            />
          ))}
        </Shadowed>
        {leaves.map((leaf, i) => (
          <LeafLabel
            key={leaf.skill.name}
            leaf={leaf}
            registerMat={(m) => {
              labelMats.current[i] = m;
            }}
          />
        ))}
      </group>

      {/* 树基石环（沿用原图腾的暖光地面呼应） */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.6, 2.95, 32]} />
        <meshBasicMaterial color={GLOW} transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>
      {/* 灯位在树干前侧：放在树心会把树干变成逆光黑影 */}
      <pointLight ref={lamp} position={[0.6, 1.5, 2.6]} intensity={6} distance={16} decay={1.5} color={GLOW} />
    </group>
  );
}
