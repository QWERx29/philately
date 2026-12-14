export const site = {
  title: 'Φάντασος Philately',
  subtitle: '集邮 · 邮票发行信息 · 邮局状态',
  author: 'Phantasus_',
  desc: '整理部分国家（或地区）的邮票发行记录，附志号、发行日期与票图；另有一份自己核对的邮局营业状态表。',
  // 首页展示的地区标签 -> 归一化到 tag 关键词
  regions: ['中国邮政', '香港', '澳门', '台湾', '韩国', '朝鲜'] as const,
  socials: {
    github: 'https://github.com/QWERx29/philately',
    profile: 'https://github.com/QWERx29',
  },
  started: '2024-12-25',
  nav: [
    { href: '/', label: '首页' },
    { href: '/archives', label: '邮票' },
    { href: '/gallery', label: '图鉴' },
    { href: '/offices', label: '邮局状态' },
    { href: '/postmark', label: 'Postmark' },
    { href: '/studio', label: '写作台' },
    { href: '/about', label: '关于' },
  ],
  /** 桌面应用「新一代集邮管理系统」的公开信息，用于 /postmark 介绍页 */
  postmark: {
    name: '新一代集邮管理系统',
    codename: 'Postmark',
    version: '1.1.0',
    license: 'MIT',
    repo: 'https://github.com/QWERx29/postmark',
    runtime: 'Electron · 本地 HTTP 服务 127.0.0.1:19876',
    platform: 'Windows 便携版 / 安装包',
  },
};

/** 从文章 slug / 标题里推断"志号"，用于邮票角标 */
export function stampNo(entry: { id: string; data: { title?: string } }): string {
  const t = entry.data.title || '';
  const m = t.match(/20\d{2}\s*[-—]\s*\d{1,2}/);
  if (m) return m[0].replace(/\s/g, '');
  const prefix = entry.id.match(/^[A-Za-z]+-\d{4}(?:-\d{1,2})?/);
  if (prefix) return prefix[0].toUpperCase();
  return '';
}

/** 站点内链接：拼接 BASE_URL，避免部署到子路径时失效 */
export function href(path: string): string {
  const base = import.meta.env.BASE_URL;
  if (/^https?:\/\//i.test(path) || path.startsWith('#')) return path;
  return `${base}${path.replace(/^\//, '')}`;
}
