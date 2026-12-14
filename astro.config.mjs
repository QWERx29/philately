// @ts-check
import { defineConfig } from 'astro/config';

// 站点根地址。若部署到 GitHub 项目页 (https://<user>.github.io/philately/)，
// 请把 base 设为 '/philately'，site 含该路径。默认按根域名部署。
export default defineConfig({
  site: 'https://qwerx29.github.io',
  // base: '/philately',
  trailingSlash: 'ignore',
  build: {
    inlineStylesheets: 'auto',
  },
  devToolbar: {
    enabled: false,
  },
});
