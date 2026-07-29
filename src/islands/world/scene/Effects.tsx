import { Bloom, ChromaticAberration, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useMemo } from "react";
import * as THREE from "three";

/** 后处理：Bloom 辉光（落日/发光体）+ 轻色散 + 暗角 */
export default function Effects() {
  // ChromaticAberrationEffect 的 offset uniform 直接持有传入对象，必须是 Vector2
  const chromaOffset = useMemo(() => new THREE.Vector2(0.0004, 0.00025), []);
  return (
    <EffectComposer>
      <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.55} luminanceSmoothing={0.3} radius={0.75} />
      <ChromaticAberration offset={chromaOffset} />
      <Vignette eskil={false} darkness={0.5} offset={0.28} />
    </EffectComposer>
  );
}
