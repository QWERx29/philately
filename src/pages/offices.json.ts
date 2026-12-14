import type { APIRoute } from 'astro';
import officeFile from '../data/offices.json';

/** 邮局状态的原始数据，供编辑台「还原基线」与外部脚本读取。 */
export const GET: APIRoute = async () =>
  new Response(JSON.stringify(officeFile, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
