import { useEffect, useRef, useState } from "react";
import { createAquascape } from "./engine/scene";
import Overlay from "./ui/Overlay";
import "./aquascape.css";

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

/**
 * 水下草缸首页。
 *
 * 分层是三明治：背景画布 → 内容 → 前景画布，鱼因此既能从卡片后面游过、
 * 也能从卡片前面掠过。要让这层关系成立，画布和内容必须待在**同一个层叠上下文**里，
 * 所以这里刻意不用一个 isolation 容器把画布裹起来 —— 它们和 <main> 一样直接挂在根上，
 * 靠 z-index 排前后（见 aquascape.css 顶部的分层表）。
 *
 * WebGL 不可用时画布不渲染，内容照常可读。
 */
export default function Aquascape() {
  const waterRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => setEnabled(webglAvailable()), []);

  /* 首页锁成一屏。要加在 body 上而不是包一层容器：UI 层得用 absolute
     铺满视口，而 absolute 需要一个定位祖先；顺带禁掉宽屏的滚动。 */
  useEffect(() => {
    document.body.classList.add("aq-page");
    return () => document.body.classList.remove("aq-page");
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const back = backRef.current;
    const front = frontRef.current;
    const water = waterRef.current;
    const stage = stageRef.current;
    if (!back || !front || !water || !stage) return;

    const handle = createAquascape(back, front, water, stage);
    return () => handle.dispose();
  }, [enabled]);

  return (
    <>
      {/* 水体底色 + 造景的定位参考框。固定在视口，内容从它上面滚过去。 */}
      <div ref={waterRef} className="aq-water" aria-hidden="true">
        <div ref={stageRef} className="aq-stage" />
      </div>

      {enabled && <canvas ref={backRef} className="aq-scene" aria-hidden="true" />}

      <Overlay />

      {enabled && <canvas ref={frontRef} className="aq-scene-front" aria-hidden="true" />}
    </>
  );
}
