// 生成 llms.txt / llms-full.txt。
// 在 `astro build` 之后执行，读取 content/ 两个集合，产物写入 dist/。
//   - llms.txt      站点简介 + 各笔记/文章标题与链接的索引
//   - llms-full.txt 拼接全部笔记/文章正文，供 LLM 一次性摄取
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "https://streakingman.com";
const SITE_NAME = "StreakingMan";
const SITE_DESC =
  "搬砖码农 / AI想法专家 / 3D打印炒面师 / 独立游戏文件夹选手 / 雕猫&哦多茄铲屎官 / 100x Engineer。这里沉淀我跟 AI 交互中习得的知识（知识库）与长文（博客）。";

/** 读取一个内容集合目录，返回按 created 倒序排列的条目 */
function readCollection(dir, routeBase) {
  const abs = join(ROOT, "content", dir);
  let files = [];
  try {
    files = readdirSync(abs);
  } catch {
    return []; // 目录不存在
  }
  return files
    .filter((f) => [".md", ".mdx"].includes(extname(f)))
    .map((f) => {
      const slug = basename(f, extname(f));
      const raw = readFileSync(join(abs, f), "utf8");
      const { data, content } = matter(raw);
      return {
        slug,
        url: `${SITE}${routeBase}/${slug}`,
        title: data.title ?? slug,
        blurb: data.summary ?? data.description ?? "",
        created: data.created ? new Date(data.created) : new Date(0),
        draft: Boolean(data.draft),
        body: content.trim(),
        data,
      };
    })
    .filter((e) => !e.draft)
    .sort((a, b) => b.created.valueOf() - a.created.valueOf());
}

const garden = readCollection("garden", "/garden");
const blog = readCollection("blog", "/blog");

// ---------- llms.txt（索引） ----------
const indexLines = [`# ${SITE_NAME}`, "", `> ${SITE_DESC}`, ""];

if (garden.length) {
  indexLines.push("## 知识库", "");
  for (const n of garden) {
    indexLines.push(`- [${n.title}](${n.url})${n.blurb ? `: ${n.blurb}` : ""}`);
  }
  indexLines.push("");
}
if (blog.length) {
  indexLines.push("## 博客", "");
  for (const p of blog) {
    indexLines.push(`- [${p.title}](${p.url})${p.blurb ? `: ${p.blurb}` : ""}`);
  }
  indexLines.push("");
}

// ---------- llms-full.txt（全文） ----------
const fullLines = [`# ${SITE_NAME}`, "", `> ${SITE_DESC}`, ""];

function appendFull(heading, entries) {
  if (!entries.length) return;
  fullLines.push(`# ${heading}`, "");
  for (const e of entries) {
    fullLines.push(`## ${e.title}`, "");
    fullLines.push(`来源: ${e.url}`);
    if (e.blurb) fullLines.push(`摘要: ${e.blurb}`);
    if (Array.isArray(e.data.tags) && e.data.tags.length) {
      fullLines.push(`标签: ${e.data.tags.join(", ")}`);
    }
    fullLines.push("", e.body, "", "---", "");
  }
}
appendFull("知识库", garden);
appendFull("博客", blog);

const outDir = join(ROOT, "dist");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "llms.txt"), indexLines.join("\n"), "utf8");
writeFileSync(join(outDir, "llms-full.txt"), fullLines.join("\n"), "utf8");

console.log(
  `[gen-llms] wrote dist/llms.txt (${garden.length} 笔记, ${blog.length} 文章) 与 dist/llms-full.txt`
);
