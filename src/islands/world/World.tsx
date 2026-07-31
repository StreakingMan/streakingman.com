import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
// 副作用导入：改写 three 的 ShaderChunk（高度雾 / 空气透视 / 软阶 cel）。
// 必须排在场景组件之前，补丁要早于任何材质被编译。
import "./scene/atmosphere";
import JourneyControls, { dockView } from "./JourneyControls";
import Sky from "./scene/Sky";
import Valley from "./scene/Valley";
import HollywoodSign from "./scene/HollywoodSign";
import Vegetation from "./scene/Vegetation";
import Grass from "./scene/Grass";
import SkillTree from "./scene/SkillTree";
import GithubSign from "./scene/GithubSign";
import Animals from "./scene/Animals";
import Effects from "./scene/Effects";
import Landmark from "./landmarks";
import PanelShell from "./panels/PanelShell";
import { CatsPanel, DemoPanel, ProjectsPanel } from "./panels";
import BlogPanel from "./panels/BlogPanel";
import GardenPanel from "./panels/GardenPanel";
import config from "@/config";
import { EXPLORE_CAM, LANDMARKS, landmarkById, type ModuleId } from "./types";

const PANEL_WIDTHS: Record<ModuleId, number> = {
  blog: 700,
  garden: 720,
  projects: 760,
  demo: 720,
  cats: 580,
};

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

function parseHash(): { module: ModuleId | null; entry: string | null } {
  const m = window.location.hash.match(/^#\/([a-z]+)(?:\/(.+))?$/);
  if (!m) return { module: null, entry: null };
  const mod = LANDMARKS.find((l) => l.id === m[1])?.id ?? null;
  const entry = mod && m[2] ? decodeURIComponent(m[2]) : null;
  return { module: mod, entry };
}

/**
 * 全 3D 站点：低多边形山谷 diorama，功能模块即场景地标，光照随当地时间昼夜变化。
 * 探索层自由环绕 → 点击地标弧线飞入 → 面板内完成全部二级交互。
 * WebGL 不可用时不渲染，经典页保持完整可用。
 */
export default function World() {
  const [enabled, setEnabled] = useState(false);
  const [module, setModule] = useState<ModuleId | null>(null);
  const [entry, setEntry] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  const moduleRef = useRef<ModuleId | null>(null);
  moduleRef.current = module;

  useEffect(() => {
    if (!webglAvailable()) return;
    setEnabled(true);
    // 深链：#/blog/<slug> 等
    const h = parseHash();
    if (h.module) {
      setModule(h.module);
      setEntry(h.entry);
    }
    const onHash = () => {
      const next = parseHash();
      if (next.module !== moduleRef.current) setArrived(false);
      moduleRef.current = next.module;
      setModule(next.module);
      setEntry(next.entry);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback(
    (m: ModuleId | null, e: string | null = null) => {
      if (m !== moduleRef.current) setArrived(false);
      moduleRef.current = m;
      setModule(m);
      setEntry(e);
      history.replaceState(null, "", m ? `#/${m}${e ? `/${encodeURIComponent(e)}` : ""}` : "#/");
    },
    []
  );

  // ESC：先退文章，再退地标
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (entry) navigate(moduleRef.current, null);
      else if (moduleRef.current) navigate(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, entry, navigate]);

  // 覆盖层接管期间锁定经典页滚动
  useEffect(() => {
    if (!enabled) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [enabled]);

  const view = useMemo(() => (module ? dockView(landmarkById(module).pos) : null), [module]);
  const panelAnchor = useMemo(() => {
    if (!module) return [0, 0, 0] as [number, number, number];
    const p = landmarkById(module).pos;
    return [p[0], p[1] + 2.6, p[2]] as [number, number, number];
  }, [module]);

  if (!enabled) return null;

  return (
    <div className="dark fixed inset-0 z-40 bg-[#0b1026]">
      <Canvas
        shadows="percentage"
        dpr={[1, 1.5]}
        camera={{ position: EXPLORE_CAM, fov: 42, near: 0.1, far: 500 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        {/* FogExp2 大气透视：密度/颜色由昼夜系统驱动（见 Sky 的 DayNightRig） */}
        <fogExp2 attach="fog" args={["#141c33", 0.005]} />

        <Suspense fallback={null}>
          <Sky />
          <Valley />
          <Grass />
          <HollywoodSign />
          <Vegetation />
          {/* 非导航物件：谷心技能树（叶子=技能）与 GitHub 立牌 */}
          <SkillTree />
          <GithubSign />
          <Animals />

          {LANDMARKS.map((l) => (
            <Landmark key={l.id} {...l} docked={module === l.id} onEnter={(id) => navigate(id)} />
          ))}

          {module && arrived && (
            <PanelShell pos={panelAnchor} width={PANEL_WIDTHS[module]} onClose={() => navigate(null)}>
              {module === "projects" && <ProjectsPanel />}
              {module === "demo" && <DemoPanel />}
              {module === "cats" && <CatsPanel />}
              {module === "blog" && (
                <BlogPanel
                  entry={entry}
                  onOpenEntry={(slug) => navigate("blog", slug)}
                  onOpen={(kind, slug) => navigate(kind, slug)}
                />
              )}
              {module === "garden" && (
                <GardenPanel
                  entry={entry}
                  onOpenEntry={(slug) => navigate("garden", slug)}
                  onOpen={(kind, slug) => navigate(kind, slug)}
                />
              )}
            </PanelShell>
          )}
        </Suspense>

        <JourneyControls view={view} onArrived={() => setArrived(true)} />
        <Effects />
      </Canvas>

      {/* HUD：标语原在主页面板，主页模块移除后收进角标 */}
      <div className="pointer-events-none absolute left-4 top-4 z-30 max-w-[min(22rem,60vw)]">
        <div className="text-sm font-bold tracking-wide text-white/70">StreakingMan</div>
        <div className="mt-1 hidden text-[11px] leading-relaxed text-white/35 sm:block">{config.slogan}</div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex flex-col items-center gap-2.5">
        {module && (
          <div className="text-xs tracking-[0.3em] text-orange-200/70">{landmarkById(module).label}</div>
        )}
        <div className="pointer-events-auto flex flex-wrap justify-center gap-2 px-4">
          {LANDMARKS.map((l) => (
            <button
              key={l.id}
              onClick={() => navigate(module === l.id ? null : l.id)}
              className={`rounded-full border px-3.5 py-1.5 text-sm backdrop-blur transition-all ${
                module === l.id
                  ? "border-orange-400/70 bg-orange-500/20 text-orange-200 shadow-[0_0_16px_rgba(249,115,22,0.4)]"
                  : "border-white/15 bg-black/40 text-white/60 hover:border-orange-400/40 hover:text-orange-200"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-white/30">
          {module ? "ESC 返回山谷 · 拖拽环绕端详" : "拖拽环绕 · 滚轮缩放 · 点击地标进入"}
        </div>
      </div>
    </div>
  );
}
