// @ts-check
import { defineConfig } from 'astro/config';
import { rehypeBase } from './src/plugins/rehype-base.mjs';

// 部署位置由环境变量决定，同一份源码可以发到不同托管：
//   GitHub Pages 项目页  https://qwerx29.github.io/philately/  → BASE_PATH=/philately/
//   Cloudflare Pages 等根域名托管                              → 不设变量，默认按根目录处理
// 默认值取 '/'，因为根域名部署是多数情况；GitHub Actions 工作流里显式设了
// BASE_PATH=/philately/，所以项目页那条链路不受影响。
const base = process.env.BASE_PATH || '/';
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
