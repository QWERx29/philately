// 搜索页：拉取构建期索引，按关键词与类型过滤，回车打开第一条。

import { escapeHtml } from './ui';

interface Item {
  kind: 'post' | 'office' | 'page';
  title: string;
  sub: string;
  text: string;
  tags: string[];
  href: string;
  date: string;
}

const input = document.querySelector<HTMLInputElement>('#search-input');
const statusEl = document.querySelector<HTMLElement>('#search-status');
const resultsEl = document.querySelector<HTMLElement>('#search-results');
const chips = [...document.querySelectorAll<HTMLButtonElement>('[data-kind]')];

let items: Item[] = [];
let kind: string = '*';
let loaded = false;

const KIND_LABEL: Record<string, string> = { post: '文章', office: '邮局', page: '页面' };

function score(item: Item, needle: string): number {
  const title = item.title.toLowerCase();
  const sub = item.sub.toLowerCase();
  const text = item.text.toLowerCase();
  let value = 0;
  if (title.includes(needle)) value += 6;
  if (title.startsWith(needle)) value += 4;
  if (sub.includes(needle)) value += 2;
  if (item.tags.some((tag) => tag.toLowerCase().includes(needle))) value += 3;
  if (text.includes(needle)) value += 1;
  return value;
}

function highlight(text: string, needle: string): string {
  const safe = escapeHtml(text);
  if (!needle) return safe;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(escaped, 'gi'), (match) => `<mark>${match}</mark>`);
}

function render() {
  if (!resultsEl || !statusEl) return;
  const needle = (input?.value ?? '').trim().toLowerCase();

  if (!loaded) {
    statusEl.textContent = '载入索引…';
    return;
  }

  if (!needle) {
    const samples = ['2025-24', '中国邮政', '暂停营业', '生肖', '首日封'];
    resultsEl.innerHTML = `
      <div class="empty" style="padding: 34px 24px">
        <strong>输入关键词开始</strong>
        索引里有 ${items.length} 条记录：${items.filter((item) => item.kind === 'post').length} 篇文章、${
          items.filter((item) => item.kind === 'office').length
        } 个邮局、${items.filter((item) => item.kind === 'page').length} 个页面。
        <div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap;margin-top:16px">
          ${samples
            .map(
              (word) =>
                `<button class="chip chip--muted" type="button" data-sample="${word}" style="cursor:pointer">${word}</button>`,
            )
            .join('')}
        </div>
      </div>`;
    statusEl.textContent = '';
    return;
  }

  const started = performance.now();
  const hits = items
    .filter((item) => kind === '*' || item.kind === kind)
    .map((item) => ({ item, value: score(item, needle) }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 40)
    .map((entry) => entry.item);

  const elapsed = Math.round(performance.now() - started);
  statusEl.textContent = `找到 ${hits.length} 条 · ${elapsed} ms`;

  if (!hits.length) {
    resultsEl.innerHTML = `<div class="empty"><strong>没有匹配</strong>换个写法试试，或者去 <a href="${import.meta.env.BASE_URL}archives">档案</a> 里翻。</div>`;
    return;
  }

  const groups = (['post', 'office', 'page'] as const).filter((key) => hits.some((item) => item.kind === key));
  resultsEl.innerHTML = groups
    .map((key) => {
      const list = hits.filter((item) => item.kind === key);
      return `
        <div class="divider-label">${KIND_LABEL[key]} · ${list.length}</div>
        <ul class="archive-list">
          ${list
            .map(
              (item) => `<li><a href="${item.href}">
                <time>${highlight(item.date || KIND_LABEL[item.kind], needle)}</time>
                <span class="title">${highlight(item.title, needle)}</span>
                <span class="tags">${highlight((item.sub || item.text).slice(0, 42), needle)}</span>
              </a></li>`,
            )
            .join('')}
        </ul>`;
    })
    .join('');
}

input?.addEventListener('input', render);
input?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    const first = resultsEl?.querySelector<HTMLAnchorElement>('.archive-list a');
    first?.click();
  }
  if (event.key === 'Escape') {
    input.value = '';
    render();
  }
});

chips.forEach((chip) =>
  chip.addEventListener('click', () => {
    kind = chip.dataset.kind ?? '*';
    chips.forEach((item) => item.setAttribute('aria-pressed', String(item === chip)));
    render();
  }),
);

resultsEl?.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>('[data-sample]');
  if (!button || !input) return;
  input.value = button.dataset.sample ?? '';
  input.focus();
  render();
});

const params = new URLSearchParams(window.location.search);
if (params.get('q') && input) {
  input.value = params.get('q') ?? '';
}

fetch(`${import.meta.env.BASE_URL}search.json`)
  .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
  .then((data: { items: Item[] }) => {
    items = data.items ?? [];
    loaded = true;
    render();
  })
  .catch(() => {
    if (statusEl) statusEl.textContent = '索引载入失败';
  });
