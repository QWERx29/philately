# Φάντασος Philately

个人集邮站点：邮票发行记录、票图图鉴、邮局营业状态，以及一枚叫 Postmark 的桌面工具的介绍页。用 Astro 构建，纯静态输出。

## 本地运行

```bash
pnpm install
pnpm dev      # 本地预览 http://localhost:4321
pnpm build    # 输出到 dist/
pnpm preview  # 预览构建结果
```

需要 Node 20 或更新版本。

## 目录

```
src/
  content/
    posts/           邮票发行记录（一篇一次发行）
    office-status/   邮局状态对比报告，每次同步一份
    pages/           关于等独立页面
  data/offices.json  邮局网点名单与当前状态
  lib/               数据解析、格式化、工具函数
  layouts/           Base、Post、Page 三种版式
  pages/             路由：首页、邮票、图鉴、邮局状态、Postmark、写作台
  scripts/           写作台与上传页的浏览器端逻辑
  styles/global.css  全站样式与主题变量
public/              图片、favicon 等原样拷贝的静态资源
```

## 内容怎么加

**邮票记录**：在 `src/content/posts/` 新建 Markdown，文件名形如 `CN-2025-01.md`（地区代码加年份和序号），frontmatter 写 `title`、`date`、`tags`、`cover`、`abstracts`，票图放 `public/images/`。正文写发行背景、图案说明。

**邮局状态报告**：在 `src/content/office-status/` 新建 `office-status-yyyymmdd.md`，用四个二级标题分节（新增 / 状态变化 / 更名 / 撤销），每节一张表。也可以直接在站点的 `/offices/upload` 页面粘贴报告，解析后下载或提交。字段与规则见 `src/content/office-status/README.md`。

**文章**：写作台 `/studio` 在浏览器里写，导出 Markdown 后放进 `src/content/posts/`。

## 主题

配色在 `src/styles/global.css` 顶部的 CSS 变量里，默认浅色纸感主题，右上角可切深色。字体、行高、圆角、阴影也都收在这些变量里。

## 部署

`astro.config.mjs` 里 `site` 指向 `https://qwerx29.github.io`，按根域名部署。构建产物 `dist/` 可以直接丢到任意静态托管；要发到 GitHub Pages 的话，把 `dist/` 推到一个开启 Pages 的仓库即可。

## 许可

文字与票图版权归原作者，代码部分随仓库。
