import type { APIRoute } from 'astro';
import { fmtDate, publishedPosts } from '../lib/post';

const base = import.meta.env.BASE_URL;

/** 写作台用：已发布文章的元数据与正文，便于「载入旧稿」再改。 */
export const GET: APIRoute = async () => {
  const posts = await publishedPosts();

  const items = posts.map((post) => ({
    id: post.id,
    slug: post.id,
    title: post.data.title,
    date: fmtDate(post.data.date),
    updated: post.data.updated ? fmtDate(post.data.updated) : '',
    tags: post.data.tags ?? [],
    cover: post.data.cover ?? '',
    abstracts: post.data.abstracts ?? '',
    draft: Boolean(post.data.draft),
    href: `${base}post/${post.id}/`,
    body: post.body,
  }));

  return new Response(JSON.stringify({ generated: new Date().toISOString(), items }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
