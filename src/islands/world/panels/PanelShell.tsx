import { Html } from "@react-three/drei";

interface Props {
  /** 面板锚点（地标上方） */
  pos: [number, number, number];
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
}

/** 驻留面板壳：Html 公告板 + 出现动画 + 关闭按钮；内容区可滚动（滚轮事件不会穿透到相机） */
export default function PanelShell({ pos, width = 680, onClose, children }: Props) {
  return (
    <Html center position={pos} distanceFactor={8} zIndexRange={[20, 0]}>
      <div
        className="animate-fade-in-up relative max-h-[68vh] overflow-y-auto rounded-3xl border border-orange-500/25 bg-black/70 p-7 text-white shadow-[0_0_80px_rgba(249,115,22,0.2)] backdrop-blur-md"
        style={{ width }}
      >
        <button
          onClick={onClose}
          aria-label="返回山谷"
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/60 transition-colors hover:border-orange-400/60 hover:text-orange-300"
        >
          ✕
        </button>
        {children}
      </div>
    </Html>
  );
}
