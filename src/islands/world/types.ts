/** 3D 世界共享类型与布局常量 */

export type ModuleId = "blog" | "garden" | "projects" | "demo" | "cats";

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
 * 山谷布局：技能树居中，溪流自北向南汇入前景湖，
 * 地标环布四周（点击后相机从谷心方向飞入，背景是远山落日）
 */
export const LANDMARKS: Landmark[] = [
  { id: "blog", label: "博客", pos: [-16, 0, -10] },
  { id: "garden", label: "知识库", pos: [15, 0, -12] },
  { id: "projects", label: "开源项目", pos: [-17, 0, 11] },
  { id: "demo", label: "Live Demo", pos: [16, 0, 12] },
  { id: "cats", label: "猫咪", pos: [0, 0, 20] },
];

export const landmarkById = (id: ModuleId): Landmark =>
  LANDMARKS.find((l) => l.id === id)!;

/**
 * 非导航物件的落点约束：
 * 1) 必须在压平的广场（r<9）内，落脚才平整；
 * 2) 必须避开各地标的驻留机位 —— dockView 把相机放在地标朝谷心一侧 9.5 处，
 *    物件压在那儿的话，点进模块相机就穿进物体里；
 * 3) 避开谷心溪流的走向，别让树干插在水里。
 */
/** 技能树：谷心略偏左后方（溪流西岸，树冠探过水面） */
export const SKILL_TREE_POS: [number, number, number] = [-2.6, 0, -2.6];
/** GitHub 立牌：前景小路旁（猫咪与 Live Demo 两个机位之间的空档），牌面朝默认机位 */
export const GITHUB_SIGN_POS: [number, number, number] = [3, 0, 6.3];
export const GITHUB_SIGN_ROT_Y = -0.1;

/** 非导航物件的植被避让圈（树/岩石不长在树冠与牌面里） */
export const PROP_KEEPOUT: { x: number; z: number; r: number }[] = [
  { x: SKILL_TREE_POS[0], z: SKILL_TREE_POS[2], r: 7.5 },
  { x: GITHUB_SIGN_POS[0], z: GITHUB_SIGN_POS[2], r: 5 },
];

/** 探索层默认机位（低机位长焦，去玩具台感） */
export const EXPLORE_CAM: [number, number, number] = [0, 9, 38];
export const EXPLORE_TARGET: [number, number, number] = [0, 2.5, 0];

/**
 * 立牌到默认机位的通视走廊：避让圈只能清掉牌子周围，
 * 视线更靠前的松树照样挡字，所以这条带子里也不长树。
 * 走向与溪流几乎重合 —— 读起来就是"水边的一片空地"。
 */
export const SIGN_VIEW_CORRIDOR = {
  from: [GITHUB_SIGN_POS[0], GITHUB_SIGN_POS[2]] as [number, number],
  to: [EXPLORE_CAM[0], 27] as [number, number],
  halfWidth: 3.2,
};
