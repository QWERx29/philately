// @ts-check
import { defineConfig } from 'astro/config';
import { rehypeBase } from './src/plugins/rehype-base.mjs';

// 站点根地址与子路径。
// 部署在 https://qwerx29.github.io/philately/ 这样的项目页时，base 必须是 '/philately'；
// 换成独立域名或用户页（根路径）时把 base 改成 '/'。
const base = '/philately/';

export default defineConfig({
  site: 'https://qwerx29.github.io',
  base,
  trailingSlash: 'ignore',
  build: {
    inlineStylesheets: 'auto',
  },
  markdown: {
    // 正文里的 ![](/images/x.png) 和 [文字](/post/xxx) 是绝对路径，
    // 部署到子路径时要补上 base，否则图片和链接会指到域名根目录。
    rehypePlugins: [[rehypeBase, { base }]],
  },
  devToolbar: {
    enabled: false,
  },
});
