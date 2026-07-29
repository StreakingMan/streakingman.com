// @ts-check
import { defineConfig, fontProviders } from "astro/config";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
export default defineConfig({
  site: "https://streakingman.com",
  integrations: [
    react(),
    mdx(),
    // /frag/*（正文片段）与 /content/*（JSON 端点）仅供 3D 世界内部消费，不进 sitemap
    sitemap({ filter: (page) => !page.includes("/frag/") && !page.includes("/content/") }),
  ],
  // 自托管字体：构建期优化 + 自动预加载 + 回退字体度量（降低 CLS）
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Smiley",
      cssVariable: "--font-smiley",
      // 系统回退，度量由 Fonts API 自动对齐
      fallbacks: ["sans-serif"],
      // local provider 的字体文件通过 options.variants 提供
      options: {
        variants: [
          {
            weight: 400,
            style: "normal",
            src: [
              "./src/assets/fonts/SmileySans-Oblique.ttf.woff2",
              "./src/assets/fonts/SmileySans-Oblique.ttf",
            ],
          },
        ],
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
