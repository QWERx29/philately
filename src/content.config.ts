import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// 归一化 tags：可能是数组(含混合类型)、字符串、null 或缺省
function toTags(v: unknown): string[] {
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  return arr.map((t) => String(t).trim()).filter(Boolean);
}

const posts = defineCollection({
  loader: glob({ pattern: '**/[^_]*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string().catch('未命名'),
    date: z.coerce.date().optional(),
    updated: z.coerce.date().optional(),
    tags: z.preprocess(toTags, z.array(z.string())),
    cover: z.string().nullish(),
    abstracts: z.string().nullish(),
    draft: z.boolean().optional().default(false),
  }),
});

const pages = defineCollection({
  loader: glob({ pattern: '**/[^_]*.md', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date().optional(),
  }),
});

// 邮局状态对比报告：文件名固定 office-status-YYYYMMDD.md，内容只记当轮变化。
// base 写 2026-10-15 时 YAML 会当成日期，所以两种都收，读的时候统一成字符串。
const officeStatus = defineCollection({
  loader: glob({ pattern: 'office-status-*.md', base: './src/content/office-status' }),
  schema: z.object({
    date: z.coerce.date().optional(),
    generated: z.union([z.string(), z.date()]).nullish(),
    source: z.union([z.string(), z.date()]).nullish(),
    base: z.union([z.string(), z.date()]).nullish(),
    sample: z.boolean().optional().default(false),
  }),
});

export const collections = { posts, pages, officeStatus };
