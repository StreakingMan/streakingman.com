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
 * 单画布：画布（z3）压在沉卡之上、浮卡与标题（z7）之下。近景鱼的 z 就在
 * 镜头跟前，深度上自然画在全部造景与沉卡内容之前 —— 曾经为"鱼在卡片前"
 * 做过双画布三明治，后来发现两块画布之间已没有任何 DOM，纯付一块全屏
 * 缓冲的合成税（实测 7ms+/帧），遂并回。画布和内容必须待在**同一个
 * 层叠上下文**里（苔藓要压住沉卡、圆钮要浮出画布），所以这里刻意不用
 * isolation 容器裹画布，靠 z-index 排前后（见 aquascape.css 顶部分层表）。
 *
 * WebGL 不可用时画布不渲染，内容照常可读。
 */
export default function Aquascape() {
  const waterRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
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
    const water = waterRef.current;
    const stage = stageRef.current;
    if (!back || !water || !stage) return;

    const handle = createAquascape(back, water, stage);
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
    </>
  );
}
