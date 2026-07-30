/** 技能数据：供谷心「技能树」使用 —— 一片叶子就是一项技能 */

/** 熟练度 1–5，决定叶片大小与标签字号 */
export type SkillLevel = 1 | 2 | 3 | 4 | 5;

export interface Skill {
  name: string;
  level: SkillLevel;
  /** 品牌色：按低比例混入叶片基色与标签，保持陶艺低饱和调性 */
  hex: string;
}

export const skills: Skill[] = [
  // 主力技能
  { name: "TypeScript", level: 5, hex: "#3178c6" },
  { name: "React", level: 5, hex: "#61dafb" },
  { name: "Vue", level: 5, hex: "#42b883" },

  // 熟练
  { name: "JavaScript", level: 4, hex: "#f7df1e" },
  { name: "Next.js", level: 4, hex: "#d5d5d5" },
  { name: "Vite", level: 4, hex: "#a259ff" },

  // 熟悉
  { name: "Node.js", level: 3, hex: "#539e43" },
  { name: "HTML/CSS", level: 3, hex: "#e34f26" },
  { name: "Nuxt", level: 3, hex: "#00dc82" },
  { name: "Canvas", level: 3, hex: "#e26a8d" },

  // 了解
  { name: "Python", level: 2, hex: "#ffd845" },
  { name: "Git", level: 2, hex: "#f05033" },
  { name: "Tailwind", level: 2, hex: "#38bdf8" },
  { name: "Three.js", level: 1, hex: "#cfcfcf" },
  { name: "Electron", level: 1, hex: "#47848f" },
];

/** 叶片半径 */
export const LEAF_RADIUS: Record<SkillLevel, number> = {
  5: 0.78,
  4: 0.62,
  3: 0.5,
  2: 0.4,
  1: 0.32,
};

/** 标签字号：与叶片同层级，远看只剩主力技能可读，走近才认得清全部 */
export const LABEL_SIZE: Record<SkillLevel, number> = {
  5: 0.36,
  4: 0.3,
  3: 0.25,
  2: 0.21,
  1: 0.19,
};
