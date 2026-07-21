---
name: distill
description: 把本次对话中值得沉淀的知识点蒸馏为一篇 garden 知识笔记，写入 content/garden/。当用户在对话结束时想归档所学、说「/distill」「蒸馏这次对话」「沉淀成笔记」时使用。
---

# distill —— 把对话蒸馏为知识笔记

把本次对话中值得沉淀的知识点，整理为一篇符合 schema 的 garden 笔记。
核心价值：把「跟 AI 的交互」沉淀为可检索的知识，减少 unknown unknown，
而不是聊完就忘。

## 执行步骤

1. **回顾对话**，找出真正有沉淀价值的知识点（通常 1 个主题，别贪多）。
2. **扫描已有笔记**：列出 `content/garden/` 下现有文件，读取它们的 `title`
   和文件名 slug，用于填写 `related`（只填真实相关的）。
3. **生成文件**：写入 `content/garden/YYYY-MM-DD-<slug>.md`，
   - 日期用今天，`<slug>` 用小写连字符英文短语。
   - frontmatter 必须严格符合下方 schema，否则 `astro build` 会失败。
4. **提示人工环节**（见最后一节），不要跳过。

## Frontmatter Schema（必须严格符合 `src/content.config.ts`）

```yaml
title: string # 笔记标题
summary: string # ≤120 字，「如果只能记住一句话」级别的提炼（必填）
unknowns: # 1-5 条：对话中暴露的、我此前不知道自己不知道的概念
  - string
questions: # 最多 3 条：下次值得追问的问题
  - string
tags: [string] # 主题标签，小写
source: claude # claude | cursor | manual | other
created: YYYY-MM-DD
related: [string] # 关联笔记的 slug（= 文件名去掉日期前缀与扩展名？不，用完整 id）
draft: false
```

> `related` 里填的是目标笔记的 **id**，即 `content/garden/` 下文件名去掉
> `.md` 扩展名的部分（含日期前缀），例如 `2026-07-21-astro-content-layer`。

## 内容模板（正文）

- **summary**：必须是提炼，不是复述。写不出来就说明还没真正理解。
- **unknowns**：诚实列出「原来我不知道自己不知道」的点，这是笔记价值所在。
- **questions**：留给三个月后的自己继续深挖的线头。
- **正文**：面向三个月后、已忘记对话上下文的自己。
  - 优先写**为什么**和**边界条件**，而不是操作步骤。
  - 代码只保留**最小示例**。
  - 用小标题分段，控制在能一口气读完的长度。

## 禁止

- 直接粘贴对话原文。
- 罗列没有提炼的要点。
- 编造 `related`——只填确实读过、确实相关的笔记。
- 为凑字数而写。允许笔记短小，不允许未经蒸馏。

## 人工环节（不可省）

生成后提醒用户：**必须过目，并至少修改一处**——改动本身就是学习。
建议在 commit message 里记一句「这篇笔记我改了什么」。
