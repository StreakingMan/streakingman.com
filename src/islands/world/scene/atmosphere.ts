import * as THREE from "three";

/**
 * 渲染层美术指令：以全局 ShaderChunk 补丁的形式改写 three 的内置管线。
 *
 * 为什么是全局补丁而不是逐材质 onBeforeCompile：场景里的 MeshStandardMaterial
 * 散落在地形/实例化植被/地标建筑/立牌各处，还有 drei 内部自己创建的材质。
 * 补 chunk 一次覆盖全部，不会漏，也不用给每个材质挂钩子。
 *
 * 三项改写（对应 BotW 观感里权重最高的部分）：
 *   1. 高度雾   —— 雾在谷底沉积、山脊探出霾层，而不是均匀指数雾
 *   2. 空气透视 —— 远景先去饱和再压向天空色，远山自然褪成色块
 *   3. 软阶 cel —— 明暗交界收成两段柔过渡，暗部抬底；外加天光边缘光
 *
 * 失配保护：注入点在当前 three 版本里找不到就跳过该项并告警。
 * 宁可退回原版渲染，也不要拼出一段编译不过的 shader 把整个画布打黑。
 */

/** 调参集中在这里；数值以 GLSL 字面量形式编译进 chunk，运行时不可变 */
const ATMO = {
  /** 雾开始沉积的世界高度 */
  fogBase: 1.0,
  /** 高度衰减率：越大霾层越薄 */
  fogFalloff: 0.045,
  /** 高处保留的雾量下限（0 = 山顶完全通透，会显得像贴纸） */
  fogFloor: 0.38,
  /** 远景去饱和强度：BotW 远景几乎只剩明度和天空色相 */
  desat: 0.4,
  /** ATMO_LESS_FOG 材质的雾量折扣 */
  lessFogScale: 0.42,
  /** 明暗交界：柔过渡区间 */
  rampLo: 0.16,
  rampHi: 0.46,
  /** 暗部下限：BotW 的背光面不是黑的，是被天光填起来的 */
  rampFloor: 0.17,
  /** 亮部第二档：受光面再收一小阶，给出"两段"读感 */
  rampTopLo: 0.62,
  rampTopHi: 0.92,
  /** 第二档的增益；ramp 顶端 = (1 - 增益) + 增益 = 1，保证不过曝 */
  rampTopGain: 0.14,
  /**
   * 边缘光：指数越大越贴边。强度要克制 —— 地形在地平线处整条轮廓都是掠视角，
   * 0.4 那一档会沿着天地交界烧出一条连续的亮边，读起来像一排路灯。
   */
  rimPower: 4.0,
  rimStrength: 0.15,
  /** 云影：世界尺度、飘移速度、最深处压暗到多少 */
  cloudScale: 0.021,
  cloudSpeed: 0.42,
  cloudDepth: 0.62,
} as const;

/**
 * 共享时钟。草海风场与地面云影都靠它驱动。
 *
 * 这是个跨材质共用的 uniform 对象：onBeforeCompile 里写进 shader.uniforms 的条目
 * 会被渲染器按引用使用，所以改这一个 .value 就能同时推动所有挂过 applyGroundShade
 * 与草材质的程序。（走全局 ShaderChunk 那条路做不到这点 —— 内置材质的 uniform
 * 是 UniformsUtils.clone 出来的，每个材质各拿一份拷贝。）
 */
export const atmoTime = { value: 0 };

/** GLSL 不接受整数字面量当 float 用，统一带小数点 */
const f = (n: number) => n.toFixed(4);

const warn = (what: string) =>
  console.warn(`[atmosphere] 注入点失配，已跳过：${what}（three 版本变动？渲染退回原版）`);

/**
 * 高度雾 + 空气透视。
 * 世界坐标从视空间反推：相机没有缩放，viewMatrix 旋转部分的转置就是它的逆。
 * 除了高度雾要用 y，云影还要拿 xz，所以整个世界坐标都传下去。
 * 走 mvPosition 而不是 transformed，是因为 sprite/points 的顶点着色器里
 * 没有 transformed，但一定有 mvPosition（原版 fog_vertex 就靠它取深度）。
 */
function patchFog(): void {
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorldPos;
#endif`;

  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorldPos = transpose( mat3( viewMatrix ) ) * mvPosition.xyz + cameraPosition;
#endif`;

  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorldPos;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;

  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	float atmoHeight = exp( - max( vFogWorldPos.y - ${f(ATMO.fogBase)}, 0.0 ) * ${f(ATMO.fogFalloff)} );
	fogFactor = saturate( fogFactor * mix( ${f(ATMO.fogFloor)}, 1.0, atmoHeight ) );
	// 内容元素的减雾开关。雾按大气密度铺开对风景是对的，但远处的字（Hollywood
	// 立牌）会被一起洗掉可读性 —— 那是品牌元素不是布景，允许它少吃一半雾。
	#ifdef ATMO_LESS_FOG
		fogFactor *= ${f(ATMO.lessFogScale)};
	#endif
	float atmoLum = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( atmoLum ), fogFactor * ${f(ATMO.desat)} );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
}

/** 直接光的 N·L 走软阶 ramp，取代线性 Lambert */
const CEL_ANCHOR = "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );";

function patchCelShading(): boolean {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment;
  if (!src.includes(CEL_ANCHOR)) return false;

  // ramp 顶端仍收敛到 1.0，避免整体过曝；底端抬到 rampFloor 模拟天光填充。
  // 注意这里只改 irradiance 的形状，阴影贴图仍在 directLight.color 上生效，
  // 所以投影该黑还是黑，被抬亮的只是背光面。
  const celRamp = /* glsl */ `
float atmoCelRamp( const in float x ) {
	float band = smoothstep( ${f(ATMO.rampLo)}, ${f(ATMO.rampHi)}, x );
	float top = smoothstep( ${f(ATMO.rampTopLo)}, ${f(ATMO.rampTopHi)}, x );
	return mix( ${f(ATMO.rampFloor)}, ${f(1 - ATMO.rampTopGain)}, band ) + top * ${f(ATMO.rampTopGain)};
}
`;

  THREE.ShaderChunk.lights_physical_pars_fragment =
    celRamp + src.replace(CEL_ANCHOR, `${CEL_ANCHOR}\n\tdotNL = atmoCelRamp( dotNL );`);
  return true;
}

/**
 * 天光边缘光。用 fogColor 着色 —— 它已经由昼夜系统驱动，
 * 于是边缘光自动跟着时刻走，不用再引一套 uniform 进来。
 *
 * 只对 MeshStandardMaterial 生效：geometryNormal / geometryViewDir
 * 由 lights_fragment_begin 定义，basic/points 材质里并不存在。
 *
 * 材质可以 define ATMO_NO_RIM 退出。细长的片状几何（草叶）必须退出：
 * 它们几乎处处掠视角，rim 恒等于 1，等于给每片叶子镶一圈白边。
 */
const RIM_ANCHOR = "gl_FragColor = vec4( outgoingLight, diffuseColor.a );";

function patchRimLight(): boolean {
  const src = THREE.ShaderChunk.opaque_fragment;
  if (!src.includes(RIM_ANCHOR)) return false;

  const rim = /* glsl */ `
#if defined( STANDARD ) && defined( USE_FOG ) && !defined( ATMO_NO_RIM )
	float atmoRim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), ${f(ATMO.rimPower)} );
	// 必须按直接光的亮度收口。掠视角下 dot(N,V)→0，rim 会吃满 ——
	// 细长的草叶几乎总是掠视角，不收的话每片叶子都镶一条白边，
	// 十万片叠起来就是一层白毛毯。挂钩到 directDiffuse 之后，
	// 边缘光只出现在被太阳照到的地方，这也正是它该有的样子。
	float atmoLit = dot( reflectedLight.directDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) );
	outgoingLight += atmoRim * saturate( atmoLit * 3.0 ) * ${f(ATMO.rimStrength)} * fogColor;
#endif
`;

  THREE.ShaderChunk.opaque_fragment = src.replace(RIM_ANCHOR, rim + RIM_ANCHOR);
  return true;
}

/**
 * 二维值噪声。给云影和草的色斑共用，只求平滑连续，不求各向同性 ——
 * 它出现在阴影的软边里，看不出网格取向。
 */
const NOISE_GLSL = /* glsl */ `
float atmoHash( vec2 p ) {
	return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
float atmoNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( atmoHash( i ), atmoHash( i + vec2( 1.0, 0.0 ) ), u.x ),
		mix( atmoHash( i + vec2( 0.0, 1.0 ) ), atmoHash( i + vec2( 1.0, 1.0 ) ), u.x ),
		u.y
	);
}
`;

export const SHADE_ANCHOR = "#include <color_fragment>";

/** 片元着色器头：共享时钟 + 噪声。挂云影或做草色斑的材质都要先注入它 */
export const ATMO_FRAG_HEADER = `uniform float uAtmoTime;\n${NOISE_GLSL}`;

/** 云影参数的 GLSL 字面量。草海自己拼一份同款云影，用同一组数才对得上接缝 */
export const CLOUD = {
  scale: f(ATMO.cloudScale),
  speed: f(ATMO.cloudSpeed),
  depth: f(ATMO.cloudDepth),
} as const;

/**
 * 飘移的云影。接在 color_fragment 之后，直接乘在 diffuseColor 上。
 * 需要 vFogWorldPos —— 材质必须参与雾（默认就是）。
 */
const CLOUD_SHADE_GLSL = /* glsl */ `
#ifdef USE_FOG
{
	vec2 atmoCp = vFogWorldPos.xz * ${f(ATMO.cloudScale)} + uAtmoTime * ${f(ATMO.cloudSpeed)} * vec2( 0.014, 0.009 );
	float atmoC = atmoNoise( atmoCp ) * 0.65 + atmoNoise( atmoCp * 2.3 ) * 0.35;
	diffuseColor.rgb *= mix( 1.0, ${f(ATMO.cloudDepth)}, smoothstep( 0.46, 0.78, atmoC ) );
}
#endif
`;

/**
 * 给一个材质挂上云影。
 *
 * 只用在地面系（地形、岩石、草海）上：BotW 里大片云影扫过草原是最强的"世界在动"的信号，
 * 但同样的斑打在树冠和建筑上会读成脏，所以不做成全局 chunk 补丁。
 *
 * 注意这会占用 material.onBeforeCompile —— 草材质自己还要改顶点着色器做风场，
 * 因此它不调这个函数，而是直接拼上面那两段（见 Grass.tsx）。
 */
export function applyCloudShade(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAtmoTime = atmoTime;
    if (!shader.fragmentShader.includes(SHADE_ANCHOR)) {
      warn("color_fragment / cloud shade");
      return;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${ATMO_FRAG_HEADER}\nvoid main() {`)
      .replace(SHADE_ANCHOR, SHADE_ANCHOR + CLOUD_SHADE_GLSL);
  };
  material.needsUpdate = true;
}

/**
 * 关掉 MeshStandardMaterial 的镜面项。
 *
 * 视线越贴近表面，电介质的菲涅尔项越趋近全反射（F90 恒为 1），同时 GGX 的
 * 可见性项 V 在 dotNV→0 时发散。两者叠在一起，视平线上那条正好被掠射到的地平线
 * 就会烧出一条连续的白光带 —— roughness=1 也压不住，日出日落尤其明显。
 *
 * 这个世界里没有一样东西该有镜面高光（黏土、草、土、石），整项归零最干净。
 * 只改 MeshStandardMaterial 那条分支（#ifdef IOR 的 #else）；水是
 * MeshPhysicalMaterial，走自己的 specularIntensity（见 Valley 的 WATER_MAT），
 * 那里保留一点点，日落时河面才有一道细的太阳碎光。
 */
const SPECULAR_ANCHOR = "\tmaterial.specularColor = vec3( 0.04 );";

function patchSpecularFalloff(): boolean {
  const src = THREE.ShaderChunk.lights_physical_fragment;
  const target = `${SPECULAR_ANCHOR}
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;`;
  if (!src.includes(target)) return false;
  THREE.ShaderChunk.lights_physical_fragment = src.replace(
    target,
    `	material.specularColor = vec3( 0.0 );
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 0.0;`
  );
  return true;
}

/**
 * 树冠风摆。整个冠作为一体平移，摆幅按它在世界里的高度放大 ——
 * 越高的树摇得越明显，树干不动。
 *
 * 和草不同，这里不按局部 y 取弯曲：树冠是挂在树干顶上的独立实例，
 * 它自己的局部坐标原点就在冠心，按局部 y 算会让冠上下撕开。
 *
 * 幅度刻意留得很小（默认 0.012 × 高度）。这不是要做"大风"，
 * 是要让静止画面有一点呼吸 —— 幅度一大就会露出树冠和阴影不同步。
 */
export function applyCanopySway(material: THREE.Material, amplitude = 0.012): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAtmoTime = atmoTime;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform float uAtmoTime;\nvoid main() {")
      .replace(
        "#include <project_vertex>",
        /* glsl */ `
	vec4 mvPosition = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		mvPosition = instanceMatrix * mvPosition;
	#endif
	{
		float swayH = max( mvPosition.y, 0.0 );
		float swayW = sin( dot( mvPosition.xz, vec2( 0.09, 0.07 ) ) - uAtmoTime * 0.9 )
			+ sin( uAtmoTime * 1.7 + mvPosition.x * 0.3 ) * 0.4;
		mvPosition.xz += vec2( 0.82, 0.57 ) * swayW * swayH * ${f(amplitude)};
	}
	mvPosition = modelViewMatrix * mvPosition;
	gl_Position = projectionMatrix * mvPosition;
`
      );
  };
  material.needsUpdate = true;
}

let installed = false;

/**
 * 幂等安装。必须在任何材质被编译前调用 —— 本模块在导入时自装，
 * 使用方只要在建场景之前 import 到即可（见 World.tsx 顶部）。
 */
export function installAtmosphere(): void {
  if (installed) return;
  installed = true;
  patchFog();
  if (!patchCelShading()) warn("lights_physical_pars_fragment / cel ramp");
  if (!patchRimLight()) warn("opaque_fragment / rim light");
  if (!patchSpecularFalloff()) warn("lights_physical_fragment / specular F90");
}

installAtmosphere();
