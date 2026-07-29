/** 3D 世界共享类型与布局常量 */

export type ModuleId = "home" | "blog" | "garden" | "projects" | "demo" | "cats";

export interface BlogMeta {
  id: string;
  title: string;
  description: string;
  tags: string[];
  created: string;
  updated: string | null;
}

export interface GardenMeta {
  id: string;
  title: string;
  summary: string;
  unknowns: string[];
  questions: string[];
  tags: string[];
  related: string[];
  created: string;
  updated: string | null;
}

export interface Manifest {
  blog: BlogMeta[];
  garden: GardenMeta[];
}

export interface Landmark {
  id: ModuleId;
  label: string;
  /** 地标基点（山谷地面 y≈0） */
  pos: [number, number, number];
}

/**
 * 山谷布局：图腾居中，溪流自北向南汇入前景湖，
 * 地标环布四周（点击后相机从谷心方向飞入，背景是远山落日）
 */
export const LANDMARKS: Landmark[] = [
  { id: "home", label: "主页", pos: [0, 0, -2] },
  { id: "blog", label: "博客", pos: [-16, 0, -10] },
  { id: "garden", label: "知识库", pos: [15, 0, -12] },
  { id: "projects", label: "开源项目", pos: [-17, 0, 11] },
  { id: "demo", label: "Live Demo", pos: [16, 0, 12] },
  { id: "cats", label: "猫咪", pos: [0, 0, 20] },
];

export const landmarkById = (id: ModuleId): Landmark =>
  LANDMARKS.find((l) => l.id === id)!;

/** 探索层默认机位（低机位长焦，去玩具台感） */
export const EXPLORE_CAM: [number, number, number] = [0, 9, 38];
export const EXPLORE_TARGET: [number, number, number] = [0, 2.5, 0];
