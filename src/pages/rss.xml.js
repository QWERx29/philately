import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { site } from '../lib/site';

export async function GET(context) {
  const posts = (await getCollection('posts', ({ data }) => !data.draft)).sort(
    (a, b) => +new Date(b.data.date ?? 0) - +new Date(a.data.date ?? 0),
  );

  return rss({
    title: site.title,
    description: site.desc,
    site: new URL(import.meta.env.BASE_URL, context.site),
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.abstracts || post.data.title,
      pubDate: post.data.date,
      link: `${import.meta.env.BASE_URL}post/${post.id}/`,
      categories: post.data.tags ?? [],
    })),
  });
}
