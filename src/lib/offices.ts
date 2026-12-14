/**
 * 邮局状态数据模型。
 *
 * 数据来自 src/data/offices.json（由 scripts/import-postmark-offices.mjs 从
 * postmark 参考库抽样生成）。页面构建时只读这份 JSON；页面里的「编辑台」
 * 把改动暂存在浏览器 localStorage，导出后替换 JSON 才算真正发布。
 */

export type OfficeStatus =
  | '营业'
  | '暂停'
  | '装修中'
  | '临时停业'
  | '假期营业'
  | '已撤销'
  | '更名'
  | '代办所'
  | '投递部'
  | '主题邮局'
  | '临时邮局'
  | '假邮局';

export interface StatusEvent {
  date: string;
  status: OfficeStatus;
  note?: string;
}

export interface Office {
  id: string;
  name: string;
  province: string;
  city: string;
  county: string;
  postcode: string;
  address: string;
  status: OfficeStatus;
  /** 当前状态生效日期 */
  since: string;
  note?: string;
  history: StatusEvent[];
}

export interface OfficeData {
  snapshot: string;
  source: string;
  note: string;
  updatedAt: string;
  offices: Office[];
}

interface StatusMeta {
  label: OfficeStatus;
  /** CSS 修饰符：chip--<tone> */
  tone: string;
  /** 一句话说明，用于图例与详情 */
  desc: string;
  /** 是否计入「可正常用邮」 */
  usable: boolean;
}

export const STATUS_ORDER: OfficeStatus[] = [
  '营业',
  '暂停',
  '装修中',
  '临时停业',
  '假期营业',
  '已撤销',
  '更名',
  '代办所',
  '投递部',
  '主题邮局',
  '临时邮局',
  '假邮局',
];

export const STATUS_META: Record<OfficeStatus, StatusMeta> = {
  营业: { label: '营业', tone: 'open', desc: '正常营业，可办理邮政业务', usable: true },
  暂停: { label: '暂停', tone: 'pause', desc: '官网名称标注「暂停」，暂不营业', usable: false },
  装修中: { label: '装修中', tone: 'pause', desc: '装修改造期间暂停营业', usable: false },
  临时停业: { label: '临时停业', tone: 'pause', desc: '短期停业，恢复时间以网点公告为准', usable: false },
  假期营业: { label: '假期营业', tone: 'holiday', desc: '节假日调整营业时间，仍可办理业务', usable: true },
  已撤销: { label: '已撤销', tone: 'gone', desc: '已从参考库归档，网点不再存在', usable: false },
  更名: { label: '更名', tone: 'renamed', desc: '旧名称已归档，现用名称见当地网点', usable: false },
  代办所: { label: '代办所', tone: 'agent', desc: '邮政代办所，业务范围小于邮局', usable: true },
  投递部: { label: '投递部', tone: 'delivery', desc: '只办理投递，不对外收寄', usable: false },
  主题邮局: { label: '主题邮局', tone: 'theme', desc: '主题邮局，通常有专属风景日戳', usable: true },
  临时邮局: { label: '临时邮局', tone: 'temp', desc: '临时设立的邮政服务点', usable: true },
  假邮局: { label: '假邮局', tone: 'phantom', desc: '有日戳但不在 11185 参考库的网点', usable: true },
};

export function statusMeta(status: string): StatusMeta {
  return STATUS_META[status as OfficeStatus] ?? {
    label: status as OfficeStatus,
    tone: 'muted',
    desc: '自定义状态',
    usable: true,
  };
}

/** 状态色对应的 CSS 变量，供条形图、图例、图钉共用 */
export function toneVar(tone: string): string {
  switch (tone) {
    case 'open':
      return 'var(--ok)';
    case 'gone':
    case 'renamed':
    case 'phantom':
      return 'var(--bad)';
    case 'theme':
    case 'temp':
      return 'var(--info)';
    case 'pause':
    case 'holiday':
    case 'agent':
    case 'delivery':
      return 'var(--warn)';
    default:
      return 'var(--ink-3)';
  }
}

export interface OfficeSummary {
  total: number;
  byStatus: { status: OfficeStatus; count: number; tone: string; desc: string }[];
  provinces: number;
  changed: number;
  latest: StatusEvent & { officeId: string; officeName: string; province: string };
}

export function summarize(offices: Office[]): OfficeSummary {
  const counts = new Map<string, number>();
  for (const o of offices) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);

  const byStatus = [...counts.entries()]
    .map(([status, count]) => {
      const meta = statusMeta(status);
      return { status: meta.label, count, tone: meta.tone, desc: meta.desc };
    })
    .sort((a, b) => b.count - a.count || STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));

  let latest = { date: '', status: '营业' as OfficeStatus, officeId: '', officeName: '', province: '', note: '' };
  let changed = 0;
  for (const o of offices) {
    if (o.history.length) changed++;
    const last = o.history[o.history.length - 1];
    if (last && last.date > latest.date) {
      latest = { ...last, officeId: o.id, officeName: o.name, province: o.province };
    }
  }

  return {
    total: offices.length,
    byStatus,
    provinces: new Set(offices.map((o) => o.province)).size,
    changed,
    latest,
  };
}

/** 省 → 市 → 网点 的层级，供筛选下拉与分组表格使用 */
export function provinceGroups(offices: Office[]) {
  const map = new Map<string, Map<string, Office[]>>();
  for (const o of offices) {
    if (!map.has(o.province)) map.set(o.province, new Map());
    const cities = map.get(o.province)!;
    const key = o.city || o.county || '—';
    if (!cities.has(key)) cities.set(key, []);
    cities.get(key)!.push(o);
  }
  return [...map.entries()]
    .map(([province, cities]) => ({
      province,
      cities: [...cities.entries()].map(([city, list]) => ({ city, list })),
      total: [...cities.values()].reduce((n, l) => n + l.length, 0),
    }))
    .sort((a, b) => a.province.localeCompare(b.province, 'zh-Hans-CN'));
}

export function regionLabel(o: Office): string {
  return [o.province, o.city, o.county].filter(Boolean).join(' / ');
}

/** 读 JSON 并做最低限度的形状校验，供 /offices.json 与本地导入共用 */
export function isOfficeData(value: unknown): value is OfficeData {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<OfficeData>;
  return typeof v.snapshot === 'string' && Array.isArray(v.offices);
}
