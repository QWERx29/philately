import type { APIRoute } from 'astro';
import { fmtDate, plainText, publishedPosts } from '../lib/post';
import { regionLabel, type OfficeData } from '../lib/offices';
import { allReports } from '../lib/reports';
import officeFile from '../data/offices.json';

const base = import.meta.env.BASE_URL;
const data = officeFile as OfficeData;

const PAGES = [
  { title: '首页', sub: '站点概览', text: '邮票发行 邮局状态 图鉴 写作台 Postmark', href: '/', tags: ['首页'] },
  { title: '邮票目录', sub: '按年份浏览全部发行', text: '全部邮票 发行信息 志号', href: '/archives', tags: ['邮票', '目录'] },
  { title: '邮戳图鉴', sub: '封面与戳样', text: '图片 封面 图鉴 灯箱', href: '/gallery', tags: ['图鉴'] },
  { title: '邮局状态', sub: '每同步一次的对比报告', text: '营业 暂停 撤销 更名 新增 快照 上传报告 同步', href: '/offices', tags: ['邮局', '状态', '报告'] },
  { title: '当前快照', sub: '全部网点的当前状态', text: '营业 暂停 撤销 更名 邮编 地址 检索 导出', href: '/offices/snapshot', tags: ['邮局', '快照'] },
  { title: '上传报告', sub: '发布一份对比报告', text: 'office-status markdown 上传 提交 GitHub', href: '/offices/upload', tags: ['邮局', '上传'] },
  { title: 'Postmark 应用', sub: '新一代集邮管理系统', text: '日戳 邮资机 愿望清单 地图 统计 成就 工具箱', href: '/postmark', tags: ['Postmark', '工具'] },
  { title: '写作台', sub: '撰写并发布文章', text: 'Markdown 预览 草稿 发布 GitHub', href: '/studio', tags: ['写作', '发布'] },
  { title: '标签', sub: '按标签浏览', text: '标签云', href: '/tags', tags: ['标签'] },
  { title: '关于', sub: '站点与作者', text: '作者 数据来源 版权', href: '/about', tags: ['关于'] },
];

export const GET: APIRoute = async () => {
  const posts = await publishedPosts();
  const reports = await allReports();

  const items = [
    ...posts.map((post) => ({
      kind: 'post',
      title: post.data.title,
      sub: fmtDate(post.data.date),
      text: plainText(post.body).slice(0, 500),
      tags: [...(post.data.tags ?? []), fmtDate(post.data.date).slice(0, 4)],
      href: `${base}post/${post.id}/`,
      date: fmtDate(post.data.date),
    })),
    ...reports.map((report) => ({
      kind: 'office',
      title: `${report.date} 的邮局变更`,
      sub: report.total ? `${report.total} 条变化` : '本轮没有变化',
      text: report.changes.map((change) => change.name).join(' '),
      tags: ['邮局', '报告', report.date.slice(0, 4)],
      href: `${base}offices/${report.date.replace(/-/g, '')}`,
      date: report.date,
    })),
    ...data.offices.map((office) => ({
      kind: 'office',
      title: office.name,
      sub: `${regionLabel(office)} · ${office.status}`,
      text: [office.address, office.postcode, office.note].filter(Boolean).join(' '),
      tags: [office.province, office.city, office.county, office.status, office.postcode],
      href: `${base}offices/snapshot?q=${encodeURIComponent(office.name)}`,
      date: office.since,
    })),
    ...PAGES.map((page) => ({
      kind: 'page',
      title: page.title,
      sub: page.sub,
      text: page.text,
      tags: page.tags,
      href: `${base}${page.href.replace(/^\//, '')}`,
      date: '',
    })),
  ];

  return new Response(JSON.stringify({ generated: new Date().toISOString(), count: items.length, items }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
