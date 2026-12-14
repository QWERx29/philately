/**
 * 轻量 Markdown 渲染器（浏览器端可用，无依赖）。
 *
 * 只服务于写作台的实时预览：覆盖本站文章实际用到的语法
 * （标题、段落、强调、行内代码、围栏代码块、引用、有序/无序列表、
 * 表格、分隔线、链接、图片）。正式页面仍由 Astro 的 Markdown 管线渲染，
 * 所以这里不需要做到完全兼容 CommonMark。
 */

const ESCAPE: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ESCAPE[ch]);
}

function safeUrl(url: string): string {
  const trimmed = url.trim();
  if (/^(https?:|mailto:|#|\/|\.{0,2}\/)/i.test(trimmed)) return trimmed;
  return '#';
}

function inline(text: string): string {
  const codes: string[] = [];
  let out = escapeHtml(text);

  // 行内代码先抽出来，避免其中的 * _ 被当成强调
  out = out.replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(code);
    return `\u0000CODE${codes.length - 1}\u0000`;
  });

  out = out
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src, title) => {
      const t = title ? ` title="${title}"` : '';
      return `<img src="${safeUrl(src)}" alt="${alt}"${t} loading="lazy" />`;
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const external = /^https?:/i.test(href);
      return `<a href="${safeUrl(href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');

  return out.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

interface TableState {
  header: string[];
  rows: string[][];
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  // 去掉可能粘进来的 frontmatter
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) lines.splice(0, end + 1);
  }

  const html: string[] = [];
  let i = 0;

  const isBlank = (line: string | undefined) => line === undefined || line.trim() === '';

  while (i < lines.length) {
    const line = lines[i];

    if (isBlank(line)) {
      i++;
      continue;
    }

    // 围栏代码块
    const fence = line.match(/^\s*(```|~~~)\s*([\w+-]*)\s*$/);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2];
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^\\s*${marker}`).test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      i++; // 跳过结束围栏
      html.push(
        `<pre class="md-code"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><code>${escapeHtml(body.join('\n'))}</code></pre>`,
      );
      continue;
    }

    // 分隔线
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
      html.push('<hr />');
      i++;
      continue;
    }

    // 标题
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].replace(/\s+#+\s*$/, '');
      html.push(`<h${level} id="${slugify(text)}">${inline(text)}</h${level}>`);
      i++;
      continue;
    }

    // 表格：表头 + 分隔行
    if (/^\s*\|/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const table: TableState = { header: splitRow(line), rows: [] };
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        table.rows.push(splitRow(lines[i]));
        i++;
      }
      html.push(
        `<div class="md-table"><table><thead><tr>${table.header
          .map((c) => `<th>${inline(c)}</th>`)
          .join('')}</tr></thead><tbody>${table.rows
          .map((row) => `<tr>${row.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      );
      continue;
    }

    // 引用
    if (/^\s*>\s?/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${renderMarkdown(body.join('\n'))}</blockquote>`);
      continue;
    }

    // 列表
    const listStart = line.match(/^\s*([-*+]|\d+\.)\s+/);
    if (listStart) {
      const ordered = /\d/.test(listStart[1]);
      const items: string[] = [];
      while (i < lines.length) {
        const item = lines[i].match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
        if (!item || /\d/.test(item[1]) !== ordered) break;
        let text = item[2];
        i++;
        // 缩进的续行并入当前条目
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          text += ' ' + lines[i].trim();
          i++;
        }
        items.push(`<li>${inline(text)}</li>`);
      }
      html.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`);
      continue;
    }

    // 段落：连续非空行合并
    const paragraph: string[] = [];
    while (i < lines.length && !isBlank(lines[i])) {
      const next = lines[i];
      if (
        /^\s*(```|~~~)/.test(next) ||
        /^(#{1,6})\s+/.test(next) ||
        /^\s*>\s?/.test(next) ||
        /^\s*([-*+]|\d+\.)\s+/.test(next) ||
        /^\s*\|/.test(next)
      ) {
        break;
      }
      paragraph.push(next.trim());
      i++;
    }
    if (paragraph.length) html.push(`<p>${inline(paragraph.join('\n')).replace(/\n/g, '<br />')}</p>`);
    else i++;
  }

  return html.join('\n');
}

/** 统计正文：去掉 Markdown 标记后的字符数（中文按字计） */
export function countText(source: string): { chars: number; words: number; readingMinutes: number } {
  const text = source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z0-9]+/g) ?? []).length;
  const chars = text.replace(/\s/g, '').length;
  const readingMinutes = Math.max(1, Math.round((cjk + latin * 1.5) / 400));
  return { chars, words: latin, readingMinutes };
}

/** 从正文抽标题，给写作台与文章页做目录 */
export function outline(source: string): { level: number; text: string; id: string }[] {
  return source
    .replace(/```[\s\S]*?```/g, '')
    .split('\n')
    .map((line) => line.match(/^(#{2,3})\s+(.*)$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ level: m[1].length, text: m[2].trim(), id: slugify(m[2].trim()) }));
}
