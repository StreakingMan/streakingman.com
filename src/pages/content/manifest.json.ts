import { getCollection } from "astro:content";

// 3D 世界的内容清单：博客 + 知识库元数据（正文经 /frag/* 片段路由按需获取）
export async function GET() {
  const filter = ({ data }: { data: { draft: boolean } }) =>
    import.meta.env.PROD ? !data.draft : true;

  const blog = (await getCollection("blog", filter))
    .sort((a, b) => b.data.created.valueOf() - a.data.created.valueOf())
    .map((p) => ({
      id: p.id,
      title: p.data.title,
      description: p.data.description,
      tags: p.data.tags,
      created: p.data.created.toISOString(),
      updated: p.data.updated?.toISOString() ?? null,
    }));

  const garden = (await getCollection("garden", filter))
    .sort((a, b) => b.data.created.valueOf() - a.data.created.valueOf())
    .map((n) => ({
      id: n.id,
      title: n.data.title,
      summary: n.data.summary,
      unknowns: n.data.unknowns,
      questions: n.data.questions,
      tags: n.data.tags,
      related: n.data.related,
      created: n.data.created.toISOString(),
      updated: n.data.updated?.toISOString() ?? null,
    }));

  return new Response(JSON.stringify({ blog, garden }), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
