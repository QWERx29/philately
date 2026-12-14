// @ts-check
import { defineConfig } from 'astro/config';
import { rehypeBase } from './src/plugins/rehype-base.mjs';

// 部署位置由环境变量决定，同一份源码可以发到不同托管：
//   GitHub Pages 项目页  https://qwerx29.github.io/philately/  → BASE_PATH=/philately/
//   Cloudflare Pages 等根域名托管                              → BASE_PATH=/
// 不设变量时按 GitHub Pages 项目页处理，Actions 工作流不需要额外配置。
const base = process.env.BASE_PATH || '/philately/';
const site = process.env.SITE_URL || 'https://qwerx29.github.io';

export default defineConfig({
  site,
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
