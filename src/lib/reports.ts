import { getCollection } from 'astro:content';
import { buildReport, dateFromId, type StatusReport } from './office-status';

function isoDate(value: Date | string | undefined): string {
  if (!value) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  return String(value).slice(0, 10);
}

/** frontmatter 里的日期字段统一成字符串 */
function asText(value: Date | string | undefined): string | undefined {
  if (value == null) return undefined;
  if (value instanceof Date) return isoDate(value);
  const text = String(value).trim();
  return text || undefined;
}

/** 全部对比报告，按日期倒序 */
export async function allReports(): Promise<StatusReport[]> {
  const entries = await getCollection('officeStatus');
  const reports = entries.map((entry) =>
    buildReport({
      id: entry.id,
      date: isoDate(entry.data.date) || dateFromId(entry.id),
      body: entry.body ?? '',
      generated: asText(entry.data.generated),
      source: asText(entry.data.source),
      base: asText(entry.data.base),
      sample: entry.data.sample,
    }),
  );
  return reports.sort((a, b) => b.date.localeCompare(a.date));
}

/** 某个变更的一句话描述，列表与首页共用 */
export function changeLine(change: {
  kind: string;
  name: string;
  formerName?: string;
  from?: string;
  to?: string;
  note?: string;
}): string {
  if (change.kind === 'renamed' && change.formerName) return `${change.formerName} → ${change.name}`;
  if (change.from && change.to) return `${change.from} → ${change.to}`;
  if (change.to) return change.to;
  return change.note ?? '';
}
