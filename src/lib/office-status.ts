/**
 * 邮局状态对比报告：解析与统计。
 *
 * 报告由 Postmark 每次同步后导出，文件名固定为 office-status-YYYYMMDD.md，
 * 内容只记这一轮新增、状态变化、更名、撤销的网点，不含完整名单。
 * 解析逻辑同时给构建期（Astro 页面）和浏览器（上传页预览）使用，所以这里
 * 不引用 astro:content 或任何 Node API。
 */

export type ChangeKind = 'added' | 'changed' | 'renamed' | 'removed' | 'other';

export interface StatusChange {
  kind: ChangeKind;
  /** 网点现用名称；更名记录里是新名称 */
  name: string;
  /** 更名前的旧名称 */
  formerName?: string;
  /** 省市 / 区县，原样保留报告里的写法 */
  region: string;
  /** 变更前状态 */
  from?: string;
  /** 变更后状态 */
  to?: string;
  note?: string;
}

export interface ReportMeta {
  /** YYYY-MM-DD */
  date: string;
  generated?: string;
  source?: string;
  base?: string;
  sample: boolean;
}

export interface StatusReport {
  id: string;
  date: string;
  generated?: string;
  source?: string;
  base?: string;
  sample: boolean;
  changes: StatusChange[];
  counts: Record<ChangeKind, number>;
  total: number;
  /** 去掉 frontmatter 的正文 */
  body: string;
}

export const KIND_ORDER: ChangeKind[] = ['added', 'changed', 'renamed', 'removed', 'other'];

export const KIND_META: Record<ChangeKind, { label: string; chip: string; desc: string }> = {
  added: { label: '新增', chip: 'chip--open', desc: '参考库里新出现的网点' },
  changed: { label: '状态变化', chip: 'chip--pause', desc: '状态从一种换成另一种' },
  renamed: { label: '更名', chip: 'chip--renamed', desc: '名称变了，网点还在' },
  removed: { label: '撤销', chip: 'chip--gone', desc: '已从现役参考库归档' },
  other: { label: '其他', chip: 'chip--muted', desc: '无法归入以上四类的记录' },
};

/** 报告文件名 → 日期（YYYY-MM-DD）；认不出时返回空串 */
export function dateFromId(id: string): string {
  const m = id.match(/(\d{4})-?(\d{2})-?(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

export function reportFileName(date: string): string {
  return `office-status-${date.replace(/-/g, '')}.md`;
}

function kindFromHeading(text: string): ChangeKind {
  if (/更名|改名|名称变更|名称调整/.test(text)) return 'renamed';
  if (/撤销|注销|关闭|归档|撤并/.test(text)) return 'removed';
  if (/新增|新设|新建|新收录|新备案/.test(text)) return 'added';
  if (/恢复|复业|重开|重新营业/.test(text)) return 'changed';
  if (/状态|变化|变更|调整|更新/.test(text)) return 'changed';
  return 'other';
}

/** 去掉行内 Markdown 记号，留下可读文本 */
function cleanCell(text: string): string {
  return text
    .replace(/\*\*|__/g, '')
    .replace(/`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cleanCell(cell));
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => cell === '' || /^:?-{2,}:?$/.test(cell));
}

type ColumnKey = 'name' | 'formerName' | 'newName' | 'region' | 'from' | 'to' | 'note';

function mapColumns(header: string[]): Partial<Record<ColumnKey, number>> {
  const map: Partial<Record<ColumnKey, number>> = {};
  header.forEach((raw, index) => {
    const cell = raw.replace(/\s/g, '');
    const set = (key: ColumnKey) => {
      if (map[key] === undefined) map[key] = index;
    };
    if (/原名称|旧名称|原名|变更前名称/.test(cell)) return set('formerName');
    if (/现名称|新名称|现名|变更后名称/.test(cell)) return set('newName');
    if (/原状态|旧状态|变更前/.test(cell)) return set('from');
    if (/新状态|现状态|变更后/.test(cell)) return set('to');
    if (/状态/.test(cell)) return set(map.to === undefined ? 'to' : 'from');
    if (/网点|名称|邮局|局所|机构/.test(cell)) return set('name');
    if (/地区|省市|行政区|所在地|位置|区县/.test(cell)) return set('region');
    if (/备注|说明|原因|来源/.test(cell)) return set('note');
  });
  return map;
}

function splitArrow(text: string): [string, string] | null {
  const m = text.match(/^(.*?)(?:→|->|⇒|=>|变为|改成)(.*)$/);
  if (!m) return null;
  const from = m[1].trim();
  const to = m[2].trim();
  return from || to ? [from, to] : null;
}

function rowToChange(cells: string[], kind: ChangeKind, map: Partial<Record<ColumnKey, number>>): StatusChange | null {
  const pick = (key: ColumnKey) => {
    const index = map[key];
    return index === undefined ? '' : cells[index] ?? '';
  };

  const formerName = pick('formerName');
  const newName = pick('newName');
  let name = newName || pick('name');
  let region = pick('region');
  let from = pick('from');
  let to = pick('to');
  const note = pick('note');

  // 没有可识别的列时，按单元格顺序兜底：名称、地区、状态
  if (!name && cells.length) {
    name = cells[0];
    if (!region && cells[1]) region = cells[1];
  }

  // 「营业 → 暂停」写在任意一格里的情况
  if (!from && !to) {
    for (const cell of cells) {
      const pair = splitArrow(cell);
      if (pair) {
        [from, to] = pair;
        break;
      }
    }
  }

  if (!name && formerName) name = formerName;
  if (!name) return null;

  return {
    kind,
    name,
    ...(formerName && formerName !== name ? { formerName } : {}),
    region,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(note ? { note } : {}),
  };
}

interface Section {
  kind: ChangeKind;
  lines: string[];
}

function splitSections(body: string): Section[] {
  const sections: Section[] = [];
  let current: Section = { kind: 'other', lines: [] };
  let started = false;

  for (const line of body.split(/\r?\n/)) {
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      if (started || current.lines.some((l) => l.trim())) sections.push(current);
      current = { kind: kindFromHeading(heading[1]), lines: [] };
      started = true;
      continue;
    }
    current.lines.push(line);
  }
  sections.push(current);
  return sections.filter((section) => section.lines.some((line) => line.trim()));
}

/** 解析正文（不含 frontmatter），得到变更列表 */
export function parseChanges(body: string, fallbackKind: ChangeKind = 'other'): StatusChange[] {
  const changes: StatusChange[] = [];

  for (const section of splitSections(body)) {
    let kind = section.kind;
    if (kind === 'other' && fallbackKind !== 'other') kind = fallbackKind;

    let header: string[] | null = null;
    let map: Partial<Record<ColumnKey, number>> = {};
    let inTable = false;

    for (const rawLine of section.lines) {
      const line = rawLine.trim();
      if (!line) {
        inTable = false;
        header = null;
        continue;
      }

      if (line.startsWith('|')) {
        const cells = splitRow(line);
        if (isSeparator(cells)) continue;
        if (!inTable || !header) {
          header = cells;
          map = mapColumns(cells);
          inTable = true;
          // 只有表头没有表体时按列名推断类型
          if (kind === 'other') {
            if (map.formerName !== undefined && map.newName !== undefined) kind = 'renamed';
            else if (map.from !== undefined && map.to !== undefined) kind = 'changed';
          }
          continue;
        }
        const change = rowToChange(cells, kind, map);
        if (change) changes.push(change);
        continue;
      }

      const bullet = line.match(/^[-*+]\s+(.+)$/);
      if (bullet) {
        const text = cleanCell(bullet[1]);
        const match = text.match(/^(.+?)(?:（([^）]*)）|\(([^)]*)\))?\s*(?:[：:]\s*(.*))?$/);
        if (!match) continue;
        const name = match[1].trim();
        const region = (match[2] ?? match[3] ?? '').trim();
        const rest = (match[4] ?? '').trim();
        const pair = rest ? splitArrow(rest) : null;
        if (!name) continue;
        // 没有分类标题时，带箭头的一律当状态变化
        const bulletKind = kind === 'other' && pair ? 'changed' : kind;
        changes.push({
          kind: bulletKind,
          name,
          region,
          ...(pair ? { from: pair[0], to: pair[1] } : rest ? { note: rest } : {}),
        });
      }
    }
  }

  return changes;
}

function emptyCounts(): Record<ChangeKind, number> {
  return { added: 0, changed: 0, renamed: 0, removed: 0, other: 0 };
}

export function countChanges(changes: StatusChange[]): Record<ChangeKind, number> {
  const counts = emptyCounts();
  for (const change of changes) counts[change.kind] += 1;
  return counts;
}

/** 只解析正文，用于浏览器预览：frontmatter 由调用方另处理 */
export function buildReport(input: {
  id: string;
  date: string;
  body: string;
  generated?: string;
  source?: string;
  base?: string;
  sample?: boolean;
}): StatusReport {
  const changes = parseChanges(input.body);
  return {
    id: input.id,
    date: input.date,
    generated: input.generated,
    source: input.source,
    base: input.base,
    sample: input.sample ?? false,
    changes,
    counts: countChanges(changes),
    total: changes.length,
    body: input.body,
  };
}

interface Frontmatter {
  meta: Record<string, string>;
  body: string;
}

/** 极简 frontmatter 解析：只认 key: value，够上传页预览用 */
export function splitFrontmatter(raw: string): Frontmatter {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.startsWith('---')) return { meta: {}, body: text };
  const end = text.indexOf('\n---', 3);
  if (end === -1) return { meta: {}, body: text };
  const head = text.slice(3, end);
  const body = text.slice(end + 4).replace(/^\r?\n/, '');
  const meta: Record<string, string> = {};
  for (const line of head.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    meta[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  }
  return { meta, body };
}

/** 从原始 Markdown 文本解析一份报告（浏览器上传页使用） */
export function parseReport(raw: string, fallbackId = ''): StatusReport {
  const { meta, body } = splitFrontmatter(raw);
  const id = fallbackId || (meta.id ?? '');
  const date = (meta.date ?? '').slice(0, 10) || dateFromId(id);
  return buildReport({
    id,
    date,
    body,
    generated: meta.generated,
    source: meta.source,
    base: meta.base,
    sample: meta.sample === 'true',
  });
}

/** 索引页用的汇总 */
export function reportSummary(reports: StatusReport[]) {
  const counts = emptyCounts();
  const names = new Set<string>();
  for (const report of reports) {
    for (const change of report.changes) {
      counts[change.kind] += 1;
      names.add(change.name);
    }
  }
  const total = reports.reduce((sum, report) => sum + report.total, 0);
  return {
    reports: reports.length,
    total,
    offices: names.size,
    counts,
    latest: reports[0]?.date ?? '',
  };
}

/** 报告里出现过的地区，用于筛选 */
export function regionsOf(changes: StatusChange[]): string[] {
  const set = new Set<string>();
  for (const change of changes) {
    const province = change.region.split(/[/／、,，]/)[0]?.trim();
    if (province) set.add(province);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}
