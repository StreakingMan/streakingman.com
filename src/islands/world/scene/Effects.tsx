import {
  Bloom,
  EffectComposer,
  N8AO,
  Outline,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { KernelSize, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { registerOutline } from "./outline";

// 稳定的空选中集：Outline 的 selection prop 只在 deps 变化时写回效果，
// 传字面量数组会在每次重渲染时把 outline.ts 的命令式选中集清空
const NO_SELECTION: THREE.Object3D[] = [];

/**
 * 后处理链：N8AO 接触阴影 → 悬停描边 → Bloom → 轻暗角 → ACES 收尾。
 * 注意：EffectComposer 会把渲染器 toneMapping 置为 NoToneMapping，
 * 所以 ACES 必须以 effect 形式放在链尾。
 *
 * 相对旧链删掉了色散与胶片颗粒：那两样是"电影质感"的常用配方，
 * 但 BotW 一样都没有 —— 它靠强 bloom + 大气分层出氛围，画面本身是干净的。
 * N8AO 也从 1.5 压到 0.7：BotW 的环境遮蔽很轻，重 AO 会把它拉回写实。
 */
export default function Effects() {
  return (
    <EffectComposer autoClear={false}>
      {/* N8AO 全分辨率 + medium：halfRes/performance 档在几何边缘会爬动闪烁 */}
      <N8AO intensity={0.7} aoRadius={1.6} distanceFalloff={2.5} quality="medium" />
      {/*
        悬停高亮：外轮廓描边，选中集由 outline.ts 命令式驱动（见那里的注释）。
        淡青白边 —— 对齐 BotW 的可交互高光；xRay 关闭，被挡住的部分不该透出来。
      */}
      <Outline
        ref={registerOutline}
        selection={NO_SELECTION}
        edgeStrength={6}
        visibleEdgeColor={0xcdf3ff}
        hiddenEdgeColor={0xcdf3ff}
        blur
        kernelSize={KernelSize.SMALL}
        xRay={false}
      />
      {/*
        阈值以 1.0 为界。注意它作用在 ACES 之前的 HDR 值上：日照下的草叶
        本来就常年在 1.2~1.5，压到 0.82 会让整片草海过阈，在地平线那条
        叶片最密的带上糊成一串光斑。1.0 之后只剩天空、太阳与夜灯发光。
      */}
      <Bloom mipmapBlur intensity={0.6} luminanceThreshold={1.0} luminanceSmoothing={0.3} radius={0.85} />
      <Vignette eskil={false} darkness={0.25} offset={0.4} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
