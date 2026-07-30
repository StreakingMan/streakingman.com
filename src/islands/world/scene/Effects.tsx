import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  N8AO,
  Noise,
  Outline,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { KernelSize, ToneMappingMode } from "postprocessing";
import { useMemo } from "react";
import * as THREE from "three";
import { registerOutline } from "./outline";

// 稳定的空选中集：Outline 的 selection prop 只在 deps 变化时写回效果，
// 传字面量数组会在每次重渲染时把 outline.ts 的命令式选中集清空
const NO_SELECTION: THREE.Object3D[] = [];

/**
 * 后处理链：N8AO 接触阴影（clay 重量感）→ 悬停描边 → Bloom 收敛辉光 →
 * 轻色散 → 胶片颗粒 → 暗角 → ACES 色调映射收尾（统一 color grading）。
 * 注意：EffectComposer 会把渲染器 toneMapping 置为 NoToneMapping，
 * 所以 ACES 必须以 effect 形式放在链尾。
 */
export default function Effects() {
  // ChromaticAberrationEffect 的 offset uniform 直接持有传入对象，必须是 Vector2
  const chromaOffset = useMemo(() => new THREE.Vector2(0.00025, 0.00015), []);
  return (
    <EffectComposer autoClear={false}>
      {/* N8AO 全分辨率 + medium：halfRes/performance 档在几何边缘会爬动闪烁 */}
      <N8AO intensity={1.5} aoRadius={2} distanceFalloff={2.5} quality="medium" />
      {/*
        悬停高亮：外轮廓描边，选中集由 outline.ts 命令式驱动（见那里的注释）。
        暖琥珀边 + 紧核模糊，交给后面的 Bloom 顺带晕开；
        xRay 关闭 —— 被地形/树挡住的部分不该透出来。
      */}
      <Outline
        ref={registerOutline}
        selection={NO_SELECTION}
        edgeStrength={5}
        visibleEdgeColor={0xffb257}
        hiddenEdgeColor={0xffb257}
        blur
        kernelSize={KernelSize.SMALL}
        xRay={false}
      />
      <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.7} luminanceSmoothing={0.3} radius={0.7} />
      <ChromaticAberration offset={chromaOffset} />
      {/* 胶片颗粒压到若有若无：过强就是"全屏闪烁"的来源之一 */}
      <Noise opacity={0.035} />
      <Vignette eskil={false} darkness={0.45} offset={0.28} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
