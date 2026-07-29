import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  N8AO,
  Noise,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useMemo } from "react";
import * as THREE from "three";

/**
 * 后处理链：N8AO 接触阴影（clay 重量感）→ Bloom 收敛辉光 →
 * 轻色散 → 胶片颗粒 → 暗角 → ACES 色调映射收尾（统一 color grading）。
 * 注意：EffectComposer 会把渲染器 toneMapping 置为 NoToneMapping，
 * 所以 ACES 必须以 effect 形式放在链尾。
 */
export default function Effects() {
  // ChromaticAberrationEffect 的 offset uniform 直接持有传入对象，必须是 Vector2
  const chromaOffset = useMemo(() => new THREE.Vector2(0.00025, 0.00015), []);
  return (
    <EffectComposer>
      {/* N8AO 全分辨率 + medium：halfRes/performance 档在几何边缘会爬动闪烁 */}
      <N8AO intensity={1.5} aoRadius={2} distanceFalloff={2.5} quality="medium" />
      <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.7} luminanceSmoothing={0.3} radius={0.7} />
      <ChromaticAberration offset={chromaOffset} />
      {/* 胶片颗粒压到若有若无：过强就是"全屏闪烁"的来源之一 */}
      <Noise opacity={0.035} />
      <Vignette eskil={false} darkness={0.45} offset={0.28} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
