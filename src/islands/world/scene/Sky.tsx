import { Sparkles, Stars } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { computeDayNight } from "./dayNight";

// 测试钩子：?hour=14 强制某个时刻（仅影响光照，不改系统时间）
const forcedHour = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("hour");
  return v === null ? null : Number(v);
})();
const nowDate = () => {
  const d = new Date();
  if (forcedHour !== null) d.setHours(forcedHour, 0, 0, 0);
  return d;
};

/** 落日渐变穹顶：颜色由昼夜循环驱动 */
function SkyDome() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uHorizon: { value: new THREE.Color("#ff7e3d") },
          uMid: { value: new THREE.Color("#5b2a6e") },
          uZenith: { value: new THREE.Color("#1a1140") },
        },
        vertexShader: /* glsl */ `
          varying vec3 vPos;
          void main() {
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uHorizon;
          uniform vec3 uMid;
          uniform vec3 uZenith;
          varying vec3 vPos;
          void main() {
            float h = normalize(vPos).y;
            vec3 c = h < 0.22
              ? mix(uHorizon, uMid, smoothstep(-0.04, 0.22, h))
              : mix(uMid, uZenith, smoothstep(0.22, 0.75, h));
            gl_FragColor = vec4(c, 1.0);
          }
        `,
      }),
    []
  );

  useFrame(() => {
    const dn = computeDayNight(nowDate());
    (material.uniforms.uHorizon.value as THREE.Color).copy(dn.horizon);
    (material.uniforms.uMid.value as THREE.Color).copy(dn.mid);
    (material.uniforms.uZenith.value as THREE.Color).copy(dn.zenith);
  });

  return (
    <mesh material={material} scale={[170, 170, 170]} renderOrder={-10}>
      <sphereGeometry args={[1, 24, 16]} />
    </mesh>
  );
}

/** 低多边形云：颜色随昼夜（白天白、黄昏橙、夜晚暗） */
function Clouds() {
  const group = useRef<THREE.Group>(null);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#fdba74",
        emissive: "#c2410c",
        emissiveIntensity: 0.2,
        flatShading: true,
      }),
    []
  );
  const clouds = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const angle = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
        const radius = 55 + Math.random() * 30;
        return {
          pos: [Math.sin(angle) * radius, 20 + Math.random() * 10, Math.cos(angle) * radius] as const,
          puffs: Array.from({ length: 3 + (i % 3) }, (_, j) => ({
            offset: [(j - 1.5) * 2.2 + Math.random(), Math.random() * 0.8, Math.random() * 1.5] as const,
            scale: [2.4 + Math.random() * 1.6, 1 + Math.random() * 0.5, 1.4 + Math.random() * 0.8] as const,
          })),
        };
      }),
    []
  );
  const tmp = useMemo(() => ({ day: new THREE.Color(), night: new THREE.Color("#1e293b") }), []);

  useFrame((state) => {
    if (group.current) group.current.rotation.y = state.clock.elapsedTime * 0.004;
    const dn = computeDayNight(nowDate());
    // 白天近白、黄昏暖橙、夜晚深蓝灰
    tmp.day.set("#ffffff").lerp(new THREE.Color("#fdba74"), 1 - dn.sunHigh);
    material.color.copy(tmp.night).lerp(tmp.day, 1 - dn.night);
    material.emissiveIntensity = 0.2 * (1 - dn.night);
  });

  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <group key={i} position={[c.pos[0], c.pos[1], c.pos[2]]}>
          {c.puffs.map((p, j) => (
            <mesh key={j} position={[p.offset[0], p.offset[1], p.offset[2]]} scale={[p.scale[0], p.scale[1], p.scale[2]]} material={material}>
              <icosahedronGeometry args={[1, 0]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** 昼夜驱动装配：太阳/月亮/星星/萤火虫/主光源/雾 */
function DayNightRig() {
  const sunRef = useRef<THREE.Group>(null);
  const sunMat = useRef<THREE.MeshBasicMaterial>(null);
  const haloMat = useRef<THREE.MeshBasicMaterial>(null);
  const moonRef = useRef<THREE.Group>(null);
  const starsRef = useRef<THREE.Group>(null);
  const firefliesRef = useRef<THREE.Group>(null);
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const ambRef = useRef<THREE.AmbientLight>(null);
  const scene = useThree((s) => s.scene);
  const tmp = useMemo(() => ({ sunLow: new THREE.Color("#fb923c"), sunHigh: new THREE.Color("#fff7ed") }), []);

  useFrame(() => {
    const dn = computeDayNight(nowDate());

    // 太阳：位置/显隐/颜色（低垂橙、高挂白）
    if (sunRef.current) {
      sunRef.current.position.copy(dn.sunPos);
      sunRef.current.visible = dn.sunVisible;
    }
    if (sunMat.current) sunMat.current.color.copy(tmp.sunLow).lerp(tmp.sunHigh, dn.sunHigh);
    if (haloMat.current) haloMat.current.opacity = 0.18 * (1 - dn.sunHigh * 0.55);

    // 月亮
    if (moonRef.current) {
      moonRef.current.position.copy(dn.moonPos);
      moonRef.current.visible = dn.moonVisible;
    }

    // 星星与萤火虫只在夜里出现
    if (starsRef.current) starsRef.current.visible = dn.night > 0.5;
    if (firefliesRef.current) firefliesRef.current.visible = dn.night > 0.5;

    // 主光：白天追太阳，夜晚换月光（淡蓝）
    if (dirRef.current) {
      if (dn.sunVisible) {
        dirRef.current.position.copy(dn.sunPos);
        dirRef.current.color.copy(dn.dirColor);
        dirRef.current.intensity = dn.dir;
      } else {
        dirRef.current.position.copy(dn.moonPos);
        dirRef.current.color.set("#93c5fd");
        dirRef.current.intensity = dn.moonVisible ? 0.45 : 0.06;
      }
    }
    if (hemiRef.current) {
      hemiRef.current.intensity = dn.hemi;
      // 阴影色温随天空（避免固定紫色染出脏阴影），地面反射保持暖土色
      hemiRef.current.color.copy(dn.mid);
      hemiRef.current.groundColor.set("#8a7a68");
    }
    if (ambRef.current) ambRef.current.intensity = dn.amb;

    // FogExp2：雾色与密度随昼夜（大气透视，远景压成剪影）
    const fog = scene.fog as THREE.FogExp2 | null;
    if (fog) {
      fog.color.copy(dn.fog);
      fog.density = dn.fogDensity;
    }
  });

  return (
    <>
      <group ref={sunRef}>
        <mesh>
          <sphereGeometry args={[5, 24, 24]} />
          <meshBasicMaterial ref={sunMat} color="#ffedd5" fog={false} />
        </mesh>
        <mesh scale={[1.9, 1.9, 1.9]}>
          <sphereGeometry args={[5, 24, 24]} />
          <meshBasicMaterial ref={haloMat} color="#fb923c" transparent opacity={0.18} fog={false} />
        </mesh>
      </group>

      <group ref={moonRef}>
        <mesh>
          <sphereGeometry args={[3.2, 20, 20]} />
          <meshBasicMaterial color="#e2e8f0" fog={false} />
        </mesh>
        <mesh scale={[1.7, 1.7, 1.7]}>
          <sphereGeometry args={[3.2, 20, 20]} />
          <meshBasicMaterial color="#93c5fd" transparent opacity={0.12} fog={false} />
        </mesh>
      </group>

      <group ref={starsRef}>
        <Stars radius={140} depth={30} count={2500} factor={5} saturation={0} fade speed={0.5} />
      </group>
      <group ref={firefliesRef}>
        <Sparkles count={90} scale={[46, 7, 46]} position={[0, 3, 0]} size={3} speed={0.35} color="#fbbf24" opacity={0.7} />
      </group>

      <directionalLight
        ref={dirRef}
        position={[-40, 22, -55]}
        intensity={2.2}
        color="#fdba74"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-38}
        shadow-camera-right={38}
        shadow-camera-top={38}
        shadow-camera-bottom={-38}
        shadow-camera-near={1}
        shadow-camera-far={280}
        shadow-bias={-0.0003}
        shadow-normalBias={0.06}
      />
      <hemisphereLight ref={hemiRef} args={["#7c3aed", "#1a2e1a", 0.55]} />
      <ambientLight ref={ambRef} intensity={0.3} color="#c4b5fd" />
    </>
  );
}

export default function Sky() {
  return (
    <>
      <SkyDome />
      <Clouds />
      <DayNightRig />
      {/* 常置的紫色氛围补光 */}
      <pointLight position={[20, 8, 20]} intensity={25} distance={50} decay={1.5} color="#8b5cf6" />
    </>
  );
}
