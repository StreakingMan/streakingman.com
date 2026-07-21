import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

// 知识笔记：短、原子化、双链。summary/unknowns/questions 三个字段
// 在 schema 层强制「蒸馏」发生——写不出 summary 的笔记无法通过构建。
const garden = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./content/garden" }),
  schema: z.object({
    title: z.string(),
    summary: z.string().max(120), // 用自己的话一句话总结（强制）
    unknowns: z.array(z.string()), // 本次暴露的 unknown unknown
    questions: z.array(z.string()), // 延伸问题
    tags: z.array(z.string()).default([]),
    source: z.enum(["claude", "cursor", "manual", "other"]),
    created: z.coerce.date(),
    updated: z.coerce.date().optional(),
    related: z.array(z.string()).default([]), // 关联笔记 slug
    draft: z.boolean().default(false),
  }),
});

// 长文博客
const blog = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    tags: z.array(z.string()).default([]),
    created: z.coerce.date(),
    updated: z.coerce.date().optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { garden, blog };
