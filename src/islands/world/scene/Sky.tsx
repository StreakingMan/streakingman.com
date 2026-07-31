import { Sparkles, Stars } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { atmoTime } from "./atmosphere";
import { computeDayNight } from "./dayNight";
import { fbmTexture } from "./noiseTexture";

/** 天空系共享：太阳方向与"光晕强度"，由 DayNightRig 每帧写入 */
const sunDir = { value: new THREE.Vector3(0, 1, 0) };
const sunTint = { value: new THREE.Color("#ffd9a8") };
const sunGlow = { value: 0 };

/**
 * 天空穹顶：三段渐变 + 太阳前向散射。
 *
 * 只有渐变的话天空是"平"的 —— BotW 的天永远有一团朝太阳聚起来的暖光，
 * 日落时它糊满半边天，正午时收成一个小核。这里用两档 pow(dot) 叠出来：
 * 宽的那档给整片天染色，窄的那档给太阳周围的亮核。
 *
 * 方向在顶点着色器里算好传下来 —— 穹顶挂在原点而相机在 r≈38 处，
 * 直接用 normalize(position) 会把光晕算到偏离视线的方位上。
 */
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
          uSunDir: sunDir,
          uSunTint: sunTint,
          uSunGlow: sunGlow,
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vec3 world = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
            vDir = normalize( world - cameraPosition );
            gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uHorizon;
          uniform vec3 uMid;
          uniform vec3 uZenith;
          uniform vec3 uSunDir;
          uniform vec3 uSunTint;
          uniform float uSunGlow;
          varying vec3 vDir;
          void main() {
            float h = vDir.y;
            vec3 c = h < 0.22
              ? mix( uHorizon, uMid, smoothstep( -0.04, 0.22, h ) )
              : mix( uMid, uZenith, smoothstep( 0.22, 0.75, h ) );

            float toSun = max( dot( vDir, uSunDir ), 0.0 );
            float wide = pow( toSun, 3.0 ) * 0.45;
            float core = pow( toSun, 40.0 ) * 0.9;
            c += uSunTint * ( wide + core ) * uSunGlow;

            gl_FragColor = vec4( c, 1.0 );
          }
        `,
      }),
    []
  );

  useFrame(() => {
    const dn = computeDayNight();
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

const CLOUD_COUNT = 9;

/**
 * 云海。旧版是六组二十面体团块 —— 那读起来是漂浮的石头。
 *
 * 本来想做整个穹顶的滚动噪声云层（更接近 BotW 的成层结构），但探索机位在 y=9、
 * fov 42、还略微俯视：画面里地平线以上只有约 11°，再被远山吃掉大半，实测天空
 * 只占约 2% 的像素 —— 挂在中高空的云基本整个跑出画外。
 *
 * 所以改成"夹在山峦之间的云海"：一圈朝谷心立着的软边板子，落在近山与远山之间、
 * 高度压到山腰。形状交给 FBM 决定而不是几何轮廓，边界再用椭圆羽化抹掉。
 * 这是这个构图下云唯一能被看见的位置，顺带把两道山脊的层次拉开。
 *
 * （想要真正的天空云层，得先把相机压低、把天空还给画面 —— 那是另一个量级的改动。）
 */
function CloudBank() {
  const noise = useMemo(fbmTexture, []);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const clouds = useMemo(() => {
    let a = 0x51dea7;
    const rand = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return Array.from({ length: CLOUD_COUNT }, (_, i) => {
      const angle = ((i + rand() * 0.6) / CLOUD_COUNT) * Math.PI * 2;
      // 落在两道山脊之间（near r=56 / far r=74），高度压在山腰 ——
      // 这个机位的画面里天空只剩约 2%，唯一能看见云的地方就是山峦那一带，
      // 于是云不做"天上的云"，做"夹在山峦间的云海"。
      const radius = 60 + rand() * 16;
      return {
        angle,
        radius,
        y: 13 + rand() * 9,
        w: 34 + rand() * 24,
        h: 8 + rand() * 6,
        offset: [rand(), rand()] as [number, number],
      };
    });
  }, []);

  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const offsets = new Float32Array(clouds.length * 2);
    clouds.forEach((c, i) => {
      offsets[i * 2] = c.offset[0];
      offsets[i * 2 + 1] = c.offset[1];
    });
    geo.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 2));
    return geo;
  }, [clouds]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uNoise: { value: noise },
          uTime: atmoTime,
          uColor: { value: new THREE.Color("#ffffff") },
          uSunDir: sunDir,
          uSunTint: sunTint,
          uSunGlow: sunGlow,
        },
        vertexShader: /* glsl */ `
          attribute vec2 aOffset;
          varying vec2 vUv;
          varying vec2 vOffset;
          varying vec3 vDir;
          void main() {
            vUv = uv;
            vOffset = aOffset;
            vec4 local = vec4( position, 1.0 );
            #ifdef USE_INSTANCING
              local = instanceMatrix * local;
            #endif
            vec3 world = ( modelMatrix * local ).xyz;
            vDir = normalize( world - cameraPosition );
            gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uNoise;
          uniform float uTime;
          uniform vec3 uColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunTint;
          uniform float uSunGlow;
          varying vec2 vUv;
          varying vec2 vOffset;
          varying vec3 vDir;
          void main() {
            vec2 uvA = vUv * vec2( 1.1, 0.55 ) + vOffset + vec2( uTime * 0.004, 0.0 );
            vec2 uvB = vUv * vec2( 2.6, 1.3 ) + vOffset * 1.7 + vec2( uTime * 0.007, 0.0 );
            float density = texture2D( uNoise, uvA ).r * 0.66 + texture2D( uNoise, uvB ).r * 0.34;

            // 椭圆羽化：把板子的四条边抹掉，只剩中间那团
            vec2 d = ( vUv - 0.5 ) * 2.0;
            float shape = 1.0 - smoothstep( 0.35, 1.0, length( d * vec2( 0.85, 1.15 ) ) );

            float a = smoothstep( 0.38, 0.62, density ) * shape;
            if ( a < 0.004 ) discard;

            // 朝太阳那一侧镶暖边
            float toSun = max( dot( vDir, uSunDir ), 0.0 );
            vec3 c = mix( uColor, uSunTint, pow( toSun, 2.5 ) * 0.8 * uSunGlow );
            gl_FragColor = vec4( c, a * 0.95 );
          }
        `,
      }),
    [noise]
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    clouds.forEach((c, i) => {
      const x = Math.sin(c.angle) * c.radius;
      const z = Math.cos(c.angle) * c.radius;
      // 板面朝谷心立着（相机在 r≤48 内环绕，永远在正面 ±35° 内），略微下俯
      e.set(-0.12, Math.atan2(-x, -z), 0);
      mesh.setMatrixAt(i, m.compose(p.set(x, c.y, z), q.setFromEuler(e), s.set(c.w, c.h, 1)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [clouds]);

  const tmp = useMemo(
    () => ({ day: new THREE.Color(), warm: new THREE.Color("#ffe4c4"), night: new THREE.Color("#2b3850") }),
    []
  );
  useFrame(() => {
    const dn = computeDayNight();
    // 白天近白、低日暖白、夜晚深蓝灰
    tmp.day.set("#ffffff").lerp(tmp.warm, 1 - dn.sunHigh);
    (material.uniforms.uColor.value as THREE.Color).copy(tmp.night).lerp(tmp.day, 1 - dn.night);
  });

  return (
    <instancedMesh ref={meshRef} args={[geometry, material, clouds.length]} renderOrder={-9} frustumCulled={false} />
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

  useFrame((state) => {
    // 大气共享时钟：草海风场、地面云影、天上的云带都读它。放在这里是因为
    // DayNightRig 一定在场，而草海会在低端设备上被降级掉 —— 时钟不能挂在可能缺席的组件上。
    atmoTime.value = state.clock.elapsedTime;

    const dn = computeDayNight();

    // 太阳：位置/显隐/颜色（低垂橙、高挂白）
    if (sunRef.current) {
      sunRef.current.position.copy(dn.sunPos);
      sunRef.current.visible = dn.sunVisible;
    }
    if (sunMat.current) sunMat.current.color.copy(tmp.sunLow).lerp(tmp.sunHigh, dn.sunHigh);
    if (haloMat.current) haloMat.current.opacity = 0.18 * (1 - dn.sunHigh * 0.55);

    // 天空系共享量：方向、暖色、光晕强度。
    // 光晕在太阳低垂时最盛（日出日落糊满半边天），正午收成一个小核。
    sunDir.value.copy(dn.sunPos).normalize();
    sunTint.value.copy(dn.dirColor);
    sunGlow.value = (1 - dn.night) * (1 - dn.sunHigh * 0.55);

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
        dirRef.current.color.set("#a8c6f0");
        dirRef.current.intensity = dn.moonVisible ? 0.45 : 0.06;
      }
    }
    if (hemiRef.current) {
      hemiRef.current.intensity = dn.hemi;
      // 阴影色温随天空；地面反射走草绿，暗部于是偏绿而不是偏土黄
      hemiRef.current.color.copy(dn.mid);
      hemiRef.current.groundColor.set("#5d6b47");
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
        /*
          阴影偏移必须按掠射角来配。阴影相机覆盖 ±38、贴图 2048，texel ≈ 0.037 世界单位；
          原来的 normalBias 0.06 只有 1.6 个 texel，地形还是 flatShading 的粗网格时够用，
          换成平滑法线的 192 段之后，日出日落的贴地阳光会在缓坡上刷出一片条纹状自阴影。
        */
        shadow-bias={-0.0008}
        shadow-normalBias={0.35}
      />
      <hemisphereLight ref={hemiRef} args={["#9cc6e2", "#5d6b47", 0.6]} />
      <ambientLight ref={ambRef} intensity={0.3} color="#cfe0f0" />
    </>
  );
}

export default function Sky() {
  return (
    <>
      <SkyDome />
      <CloudBank />
      <DayNightRig />
    </>
  );
}
