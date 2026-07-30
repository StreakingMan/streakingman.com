import type { OutlineEffect } from "postprocessing";
import type * as THREE from "three";

/**
 * 悬停外轮廓：直接驱动后处理链里 OutlineEffect 的选中集。
 *
 * 刻意不用 @react-three/postprocessing 的 <Selection>/<Select>：那套的 context
 * 每次选中都换身份，Select 的 effect 会随之反复重跑并再次 setState，
 * 直接打到 React 的「Maximum update depth exceeded」。
 * 这里绕开 React 状态 —— 悬停只改 selection，不触发任何重渲染。
 */
let effect: OutlineEffect | null = null;
let root: THREE.Object3D | null = null;
const meshes: THREE.Object3D[] = [];

function apply() {
  if (!effect) return;
  meshes.length = 0;
  // postprocessing 的 selection 靠 object.layers 逐个物体生效，必须展开到 mesh
  root?.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o);
  });
  if (meshes.length) effect.selection.set(meshes);
  else effect.selection.clear();
}

/** Effects 里挂 <Outline> 时用 callback ref 注册（卸载时会收到 null） */
export function registerOutline(e: OutlineEffect | null) {
  effect = e;
  apply();
}

/** 悬停进入：传入要高亮的根节点（一个组或单个 mesh，组会展开到全部 mesh） */
export function outline(target: THREE.Object3D | null) {
  root = target;
  apply();
}

/** 悬停离开／组件卸载：只有当前高亮的就是自己时才清，免得抢掉别人的高亮 */
export function clearOutline(target: THREE.Object3D | null) {
  if (target && root === target) outline(null);
}
