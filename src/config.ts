export interface Project {
  name: string;
  description: string;
  url: string;
  stars?: number;
  tech: string[];
}

export interface LivePreviewProject {
  name: string;
  url: string;
}

interface Config {
  title: {
    normal: string;
    highlight: string;
  };
  slogan: string;
  projects: Project[];
  livePreviewProjects: LivePreviewProject[];
  social: {
    github: string;
    blog: string;
  };
  /** ICP 备案号，如「浙ICP备xxxxxxxx号-1」。空着就不显示；填上后所有页面底部出现、链接到工信部备案系统 */
  icp: string;
  /** 公安联网备案号，如「浙公网安备xxxxxxxxxxxxxx号」。空着就不显示；填上后跟在 ICP 备案号后面、链接到全国互联网安全管理服务平台的查询页 */
  gongan: string;
}

const config: Config = {
  title: {
    normal: "Streaking",
    highlight: "Man!",
  },
  slogan:
    "AI 时代 100x Engineer / 顶流应用想法专家 / 3D打印炒面师 / 独立游戏文件夹开发者 / 雕猫 & 哦多茄 铲屎官",
  projects: [
    {
      name: "solvable-sheep-game",
      description:
        "能够解出来的「羊了个羊」小游戏 demo，React 实现，支持自定义主题",
      url: "https://github.com/StreakingMan/solvable-sheep-game",
      stars: 403,
      tech: ["React", "TypeScript", "Vite"],
    },
    {
      name: "vue3-resume-editor",
      description: "Vue3 在线简历编辑器，轻松制作一份精美简历",
      url: "https://github.com/StreakingMan/vue3-resume-editor",
      stars: 46,
      tech: ["Vue3", "TypeScript"],
    },
    {
      name: "vitepress-blogmate",
      description:
        "集成 VitePress 强大功能的博客主题和编辑器工具集，支持标签、分类、图片管理",
      url: "https://github.com/StreakingMan/vitepress-blogmate",
      stars: 7,
      tech: ["Vue", "VitePress"],
    },
    {
      name: "streakingman.github.io",
      description: "早期个人技术博客（Jekyll），内容后续迁入本站知识库/博客",
      url: "https://github.com/StreakingMan/streakingman.github.io",
      stars: 5,
      tech: ["Jekyll", "HTML"],
    },
    {
      name: "naraka-2d",
      description: "永劫无间横版格斗游戏，独立游戏开发尝试",
      url: "https://github.com/StreakingMan/naraka-2d",
      stars: 4,
      tech: ["TypeScript", "Canvas"],
    },
    {
      name: "homebooks",
      description: "书墙项目，个人藏书管理系统",
      url: "https://github.com/StreakingMan/homebooks",
      tech: ["Vue", "Nuxt"],
    },
    {
      name: "texas-holdem",
      description: "德州扑克交互式模拟教学演示",
      url: "https://github.com/StreakingMan/texas-holdem",
      tech: ["Vue", "Canvas"],
    },
  ],
  livePreviewProjects: [
    {
      name: "羊了个羊",
      url: "https://solvable-sheep-game.streakingman.com",
    },
    {
      name: "德州扑克教学",
      url: "https://texas.streakingman.com",
    },
    {
      name: "在线简历编辑器",
      url: "https://resume-editor.streakingman.com",
    },
    {
      name: "Todo 应用",
      url: "https://todo.streakingman.com",
    },
  ],
  social: {
    github: "https://github.com/StreakingMan",
    // 博客已并入本仓库，指向站内 /blog（旧域名 blog.streakingman.com 做重定向）
    blog: "/blog",
  },
  // 网站备案号（主体 浙ICP备2026077549号，本站是 -3），阿里云订单 2030894632625，2026-12 通过
  icp: "浙ICP备2026077549号-3",
  // 公安联网备案号，2026-12 通过
  gongan: "浙公网安备33010902005521号",
};

/** 公安备案号在全国互联网安全管理服务平台上的查询页（号里的数字就是查询码） */
export function gonganUrl(gongan: string): string {
  return `https://beian.mps.gov.cn/#/query/webSearch?code=${gongan.replace(/\D/g, "")}`;
}

export default config;
