import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'posts'>;

export function fmtDate(d?: Date | string): string {
  if (!d) return '';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function fmtDateCN(d?: Date | string): string {
  if (!d) return '';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()} 年 ${dt.getMonth() + 1} 月 ${dt.getDate()} 日`;
}

/** 摘要：优先 abstracts，否则截取正文 */
export function excerpt(data: { abstracts?: string }, body?: string, n = 64): string {
  if (data.abstracts && data.abstracts !== '详情如下' && data.abstracts !== '...') {
    return data.abstracts.length > n ? data.abstracts.slice(0, n) + '…' : data.abstracts;
  }
  const text = (body || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/[#>*_`~\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? (text.length > n ? text.slice(0, n) + '…' : text) : '查看发行详情';
}

/** 去掉 Markdown 标记，得到用于搜索与摘要的纯文本 */
export function plainText(body?: string): string {
  return (body || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>#|~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function coverHref(cover?: string): string | undefined {
  if (!cover) return undefined;
  if (/^https?:\/\//i.test(cover)) return cover;
  const base = import.meta.env.BASE_URL;
  const clean = cover.replace(/^\.?\//, '');
  return `${base}${clean}`;
}

/** 阅读时长（分钟），按中文 400 字 / 分钟估算，至少 1 分钟 */
export function readingMinutes(body?: string): number {
  const text = plainText(body);
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z0-9]+/g) ?? []).length;
  return Math.max(1, Math.round((cjk + latin * 1.6) / 400));
}

export function postTags(post: Post): string[] {
  return post.data.tags ?? [];
}

export function postHref(post: Post): string {
  return `${import.meta.env.BASE_URL}post/${post.id}/`;
}

/** 全部已发布文章，按日期倒序（无日期的排在最后） */
export async function publishedPosts(): Promise<Post[]> {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  const time = (post: Post) => (post.data.date ? +new Date(post.data.date) : 0);
  return posts.sort((a, b) => time(b) - time(a));
}

/** 标签 → 文章数，按数量倒序 */
export function tagCounts(posts: Post[]): { tag: string; count: number }[] {
  const map = new Map<string, number>();
  for (const post of posts) {
    for (const tag of postTags(post)) map.set(tag, (map.get(tag) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hans-CN'));
}

/** 同标签越多越相关，其次按时间靠近 */
export function relatedPosts(posts: Post[], current: Post, limit = 3): Post[] {
  const tags = new Set(postTags(current));
  const time = (post: Post) => (post.data.date ? +new Date(post.data.date) : 0);
  return posts
    .filter((post) => post.id !== current.id)
    .map((post) => ({
      post,
      shared: postTags(post).filter((tag) => tags.has(tag)).length,
      gap: Math.abs(time(post) - time(current)),
    }))
    .sort((a, b) => b.shared - a.shared || a.gap - b.gap)
    .slice(0, limit)
    .map((entry) => entry.post);
}
