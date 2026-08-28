/** 内容清单类型（供首页卡片使用） */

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
