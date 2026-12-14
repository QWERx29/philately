// 站内搜索的匹配逻辑，搜索面板与 /search 页共用。

export type IndexKind = 'post' | 'office' | 'page';

export interface IndexItem {
  kind: IndexKind;
  title: string;
  sub?: string;
  text?: string;
  tags?: string[];
  href: string;
  date?: string;
}

export const KIND_LABEL: Record<IndexKind, string> = {
  post: '文章',
  office: '邮局',
  page: '页面',
};

export function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function scoreToken(item: IndexItem, token: string): number {
  const title = normalize(item.title);
  const sub = normalize(item.sub ?? '');
  const text = normalize(item.text ?? '');
  const tags = normalize((item.tags ?? []).join(' '));

  let score = 0;
  if (title.startsWith(token)) score += 80;
  else if (title.includes(token)) score += 55;
  if (tags.includes(token)) score += 26;
  if (sub.includes(token)) score += 16;
  if (text.includes(token)) score += 6;

  return score;
}

/** 返回 -1 表示不匹配；分数越高越靠前 */
export function scoreItem(item: IndexItem, query: string): number {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (!tokens.length) return -1;

  let total = 0;
  for (const token of tokens) {
    const s = scoreToken(item, token);
    if (s === 0) return -1;
    total += s;
  }
  if (normalize(item.title).includes(normalize(query))) total += 30;
  return total;
}

export function searchItems(items: IndexItem[], query: string, limit = 40): IndexItem[] {
  const q = normalize(query);
  if (!q) return [];
  return items
    .map((item) => ({ item, score: scoreItem(item, q) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.item.date ?? '').localeCompare(a.item.date ?? '');
    })
    .slice(0, limit)
    .map((entry) => entry.item);
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/** 把命中词包成 <mark>，输入按纯文本处理 */
export function highlight(text: string, query: string): string {
  const tokens = normalize(query).split(' ').filter(Boolean);
  let out = escapeHtml(text);
  if (!tokens.length) return out;

  for (const token of tokens) {
    const escaped = escapeHtml(token).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), (match) => `<mark>${match}</mark>`);
  }
  return out;
}

/** 从正文里截取命中片段，供结果列表做摘要 */
export function snippet(text: string, query: string, radius = 46): string {
  const plain = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!plain) return '';
  const token = normalize(query).split(' ').find(Boolean);
  if (!token) return plain.slice(0, radius * 2);

  const index = plain.toLowerCase().indexOf(token);
  if (index < 0) return plain.slice(0, radius * 2);

  const start = Math.max(0, index - radius);
  const end = Math.min(plain.length, index + token.length + radius);
  return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
}
