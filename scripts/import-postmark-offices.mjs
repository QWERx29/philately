#!/usr/bin/env node
/**
 * 从 postmark 参考库抽样生成站点的邮局数据。
 *
 * 用法（在 philately 根目录）：
 *   node scripts/import-postmark-offices.mjs
 *
 * 读取 ../postmark/base/post{省缩写}+base.csv（GBK）与 base_old.csv（GBK），
 * 按省抽样：带营业状态标注的网点、跨地市的普通网点、已撤销 / 更名的归档网点。
 * 输出 src/data/offices.json，供 /offices 页面构建时读取。
 *
 * 依赖 postmark/node_modules 里的 iconv-lite；不往本仓库新增依赖。
 * 这是**抽样**而不是全量导出：完整网点库留在 postmark 应用里。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const postmarkDir = path.resolve(root, '../postmark');
const require = createRequire(path.join(postmarkDir, 'package.json'));
const iconv = require('iconv-lite');

const SNAPSHOT = '2026-10-18';
const STATUS_MARKERS = ['暂停', '装修中', '临时停业', '假期营业', '撤销', '更名'];

/** 简易 CSV 解析：支持引号包裹与转义引号 */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function readCsv(file) {
  const buf = fs.readFileSync(file);
  const text = iconv.decode(buf, 'gbk');
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map(parseCsvLine);
}

function decodeUtf8Csv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map(parseCsvLine);
}

function splitStatus(name) {
  const m = name.match(/[（(]([^）)]{1,8})[）)]\s*$/);
  if (!m) return { name: name.trim(), marker: '' };
  const marker = m[1].trim();
  if (!STATUS_MARKERS.includes(marker)) return { name: name.trim(), marker: '' };
  return { name: name.slice(0, m.index).trim(), marker };
}

function bad(text) {
  return !text || text.includes('\uFFFD') || /[\u0000-\u001f]/.test(text);
}

function officeId(prefix, ...parts) {
  const hash = crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 8);
  return `${prefix}-${hash}`;
}

const provinceOrder = [
  '北京市', '天津市', '河北省', '山西省', '内蒙古自治区', '辽宁省', '吉林省', '黑龙江省',
  '上海市', '江苏省', '浙江省', '安徽省', '福建省', '江西省', '山东省', '河南省',
  '湖北省', '湖南省', '广东省', '广西壮族自治区', '海南省', '重庆市', '四川省',
  '贵州省', '云南省', '西藏自治区', '陕西省', '甘肃省', '青海省', '宁夏回族自治区',
  '新疆维吾尔自治区',
];

const files = fs.readdirSync(path.join(postmarkDir, 'base')).filter((f) => /^post[a-z]{2}\+base\.csv$/.test(f));
const skip = new Set(['posthk+base.csv', 'postmo+base.csv', 'posttw+base.csv']);
const byProvince = new Map();

for (const file of files) {
  if (skip.has(file)) continue;
  const rows = readCsv(path.join(postmarkDir, 'base', file)).slice(1);
  for (const cols of rows) {
    const [province, city, county, rawName, postcode, address] = cols;
    if (!province || bad(rawName)) continue;
    const { name, marker } = splitStatus(rawName);
    if (bad(name)) continue;
    if (!byProvince.has(province)) byProvince.set(province, []);
    byProvince.get(province).push({ province, city, county, name, postcode, address, marker });
  }
}

// 归档：撤销 / 更名
const archive = new Map();
for (const cols of readCsv(path.join(postmarkDir, 'base', 'base_old.csv')).slice(1)) {
  const [source, province, city, county, rawName, postcode, address, , , reason, archivedAt] = cols;
  if (source !== 'post' || !province || bad(rawName)) continue;
  if (reason !== '撤销' && reason !== '名称变化') continue;
  const { name } = splitStatus(rawName);
  if (bad(name)) continue;
  if (!archive.has(province)) archive.set(province, []);
  archive.get(province).push({
    province, city, county, name, postcode, address,
    reason,
    date: (archivedAt || '').slice(0, 10) || SNAPSHOT,
  });
}

function pickEvenly(list, count) {
  if (list.length <= count) return list.slice();
  const out = [];
  const step = list.length / count;
  for (let i = 0; i < count; i++) out.push(list[Math.floor(i * step)]);
  return out;
}

function pickAcrossCities(list, count) {
  const byCity = new Map();
  for (const row of list) {
    if (!byCity.has(row.city)) byCity.set(row.city, []);
    byCity.get(row.city).push(row);
  }
  const cities = [...byCity.keys()];
  const picked = [];
  let round = 0;
  while (picked.length < count && round < 40) {
    let added = false;
    for (const city of cities) {
      const bucket = byCity.get(city);
      if (bucket[round]) {
        picked.push(bucket[round]);
        added = true;
        if (picked.length >= count) break;
      }
    }
    if (!added) break;
    round++;
  }
  return picked;
}

const offices = [];
const seen = new Set();

function pushOffice(row, status, history, note = '') {
  const key = `${row.province}|${row.name}|${row.postcode}`;
  if (seen.has(key)) return;
  seen.add(key);
  offices.push({
    id: officeId('cn', key),
    name: row.name,
    province: row.province,
    city: row.city || '',
    county: row.county || '',
    postcode: row.postcode || '',
    address: row.address || '',
    status,
    since: history.length ? history[history.length - 1].date : SNAPSHOT,
    note,
    history,
  });
}

const provinces = [...byProvince.keys()].sort(
  (a, b) => (provinceOrder.indexOf(a) + 1 || 99) - (provinceOrder.indexOf(b) + 1 || 99),
);

for (const province of provinces) {
  const rows = byProvince.get(province);
  const statused = rows.filter((r) => r.marker);
  const normal = rows.filter((r) => !r.marker);

  for (const row of pickEvenly(statused, 5)) {
    const status = row.marker === '撤销' ? '已撤销' : row.marker;
    pushOffice(row, status, [{ date: SNAPSHOT, status, note: '官网网点名称标注' }], '名称后缀标注营业状态');
  }

  for (const row of pickAcrossCities(normal, 7)) {
    pushOffice(row, '营业', [], '');
  }

  const archived = archive.get(province) || [];
  for (const row of pickEvenly(archived.filter((r) => r.reason === '撤销'), 2)) {
    pushOffice(row, '已撤销', [{ date: row.date, status: '已撤销', note: '参考库归档：撤销' }], '已从当前参考库转入历史归档');
  }
  for (const row of pickEvenly(archived.filter((r) => r.reason === '名称变化'), 1)) {
    pushOffice(row, '更名', [{ date: row.date, status: '更名', note: '参考库归档：名称变化' }], '旧名称，现用名称见当地网点');
  }
}

// 港澳台抽样
const hkRows = decodeUtf8Csv(path.join(postmarkDir, 'base', 'posthk+base.csv')).slice(1);
for (const [region, name, code, address] of pickEvenly(hkRows, 6)) {
  if (bad(name)) continue;
  const key = `香港|${name}|${code}`;
  offices.push({
    id: officeId('hk', key), name, province: '香港特别行政区', city: region, county: '',
    postcode: '', address, status: '营业', since: SNAPSHOT, note: code ? `代号 ${code}` : '',
    history: [],
  });
}

const moRows = decodeUtf8Csv(path.join(postmarkDir, 'base', 'postmo+base.csv')).slice(1);
for (const [name, address] of pickEvenly(moRows, 5)) {
  if (bad(name)) continue;
  const key = `澳门|${name}`;
  offices.push({
    id: officeId('mo', key), name, province: '澳门特别行政区', city: '澳门', county: '',
    postcode: '', address, status: '营业', since: SNAPSHOT, note: '', history: [],
  });
}

const twRows = decodeUtf8Csv(path.join(postmarkDir, 'base', 'posttw+base.csv')).slice(1);
for (const [postcode, name, , address] of pickEvenly(twRows, 5)) {
  if (bad(name)) continue;
  const key = `台湾|${name}|${postcode}`;
  offices.push({
    id: officeId('tw', key), name, province: '台湾省', city: '', county: '',
    postcode, address, status: '营业', since: SNAPSHOT, note: '', history: [],
  });
}

const agRows = decodeUtf8Csv(path.join(postmarkDir, 'base', 'agencytw+base.csv')).slice(1);
for (const [postcode, name, address, parent] of pickEvenly(agRows, 2)) {
  if (bad(name)) continue;
  const key = `台湾代办所|${name}|${postcode}`;
  offices.push({
    id: officeId('tw', key), name, province: '台湾省', city: '', county: '',
    postcode, address, status: '代办所', since: SNAPSHOT, note: parent ? `管辖：${parent}` : '',
    history: [],
  });
}

const order = (p) => {
  const i = provinceOrder.indexOf(p);
  return i === -1 ? 90 + ['香港特别行政区', '澳门特别行政区', '台湾省'].indexOf(p) : i;
};
offices.sort((a, b) => order(a.province) - order(b.province) || a.name.localeCompare(b.name, 'zh-Hans-CN'));

const out = {
  snapshot: SNAPSHOT,
  source: 'postmark 参考库 · 中国邮政官网 / 国家邮政局备案系统',
  note: '抽样数据：每省保留带营业状态标注的网点、跨地市普通网点与已撤销 / 更名归档网点；完整网点库在 postmark 应用内。',
  updatedAt: SNAPSHOT,
  offices,
};

const target = path.join(root, 'src', 'data', 'offices.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n', 'utf8');

const counts = {};
for (const o of offices) counts[o.status] = (counts[o.status] || 0) + 1;
console.log(`写入 ${path.relative(root, target)}：${offices.length} 个网点`);
console.log(counts);
