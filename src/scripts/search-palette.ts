// Ctrl + K 全站搜索面板。

import { KIND_LABEL, highlight, searchItems, type IndexItem } from './search-core';

const base = import.meta.env.BASE_URL;
const palette = document.getElementById('search-palette');
const input = document.getElementById('palette-input') as HTMLInputElement | null;
const results = document.getElementById('palette-results');

if (palette && input && results) {
  let items: IndexItem[] | null = null;
  let loading: Promise<void> | null = null;
  let activeIndex = -1;

  async function loadIndex() {
    if (items) return;
    if (!loading) {
      loading = fetch(`${base}search.json`)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then((data: { items?: IndexItem[] }) => {
          items = data.items ?? [];
        })
        .catch(() => {
          items = [];
        });
    }
    await loading;
  }

  function open() {
    palette!.hidden = false;
    document.body.classList.add('is-locked');
    requestAnimationFrame(() => palette!.classList.add('is-open'));
    input!.value = '';
    renderDefault();
    input!.focus();
    void loadIndex();
  }

  function close() {
    palette!.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    window.setTimeout(() => {
      palette!.hidden = true;
    }, 190);
  }

  const isOpen = () => palette.classList.contains('is-open');

  function itemRow(item: IndexItem, query: string): string {
    const sub = item.sub ? `<span class="sub">${highlight(item.sub, query)}</span>` : '';
    return `<div class="palette__item" role="option" data-href="${item.href}">
      <span class="kind">${KIND_LABEL[item.kind] ?? item.kind}</span>
      <span class="text">${highlight(item.title, query)}</span>
      ${sub}
    </div>`;
  }

  function renderDefault() {
    if (!items) {
      results!.innerHTML = `<div class="palette__empty">正在载入索引…</div>`;
      return;
    }
    const posts = items.filter((i) => i.kind === 'post').slice(0, 5);
    const pages = items.filter((i) => i.kind === 'page');
    const offices = items.filter((i) => i.kind === 'office').slice(0, 4);
    const groups: { label: string; list: IndexItem[] }[] = [
      { label: '最近文章', list: posts },
      { label: '页面', list: pages },
      { label: '邮局', list: offices },
    ];

    results!.innerHTML = groups
      .filter((g) => g.list.length)
      .map(
        (group) =>
          `<div class="palette__group-label">${group.label}</div>${group.list
            .map((item) => itemRow(item, ''))
            .join('')}`,
      )
      .join('');
    activeIndex = -1;
  }

  function renderQuery(query: string) {
    const found = searchItems(items ?? [], query, 24);

    if (!query.trim()) {
      renderDefault();
      return;
    }

    if (!found.length) {
      results!.innerHTML = `<div class="palette__empty">没有匹配「${escapeText(query)}」的内容。<br />试试机构号、邮编、省名或文章标题。</div>`;
      activeIndex = -1;
      return;
    }

    const order: IndexItem['kind'][] = ['post', 'office', 'page'];
    const groups = order
      .map((kind) => ({ kind, list: found.filter((item) => item.kind === kind) }))
      .filter((g) => g.list.length);

    const html = groups
      .map(
        (group) =>
          `<div class="palette__group-label">${KIND_LABEL[group.kind]}</div>${group.list
            .map((item) => itemRow(item, query))
            .join('')}`,
      )
      .join('');

    const allHref = `${base}search?q=${encodeURIComponent(query)}`;
    results!.innerHTML = `${html}
      <div class="palette__group-label">更多</div>
      <div class="palette__item" role="option" data-href="${allHref}">
        <span class="kind">全部</span>
        <span class="text">在搜索页查看「${escapeText(query)}」的全部结果</span>
      </div>`;

    activeIndex = -1;
  }

  function escapeText(text: string): string {
    return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  }

  function setActive(next: number) {
    const rows = [...results!.querySelectorAll<HTMLElement>('.palette__item')];
    if (!rows.length) return;
    activeIndex = (next + rows.length) % rows.length;
    rows.forEach((row, index) => row.classList.toggle('is-active', index === activeIndex));
    rows[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }

  function go(href: string) {
    if (!href) return;
    close();
    window.location.href = href;
  }

  // 事件
  document.querySelectorAll('[data-search-open]').forEach((btn) =>
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      isOpen() ? close() : open();
    }),
  );

  palette.addEventListener('click', (event) => {
    if (event.target === palette) close();
    const row = (event.target as HTMLElement).closest<HTMLElement>('.palette__item');
    if (row) go(row.dataset.href ?? '');
  });

  palette.addEventListener('mousemove', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.palette__item');
    if (!row) return;
    const rows = [...results!.querySelectorAll<HTMLElement>('.palette__item')];
    const index = rows.indexOf(row);
    if (index >= 0 && index !== activeIndex) setActive(index);
  });

  input.addEventListener('input', () => {
    const query = input.value;
    if (!items) {
      void loadIndex().then(() => renderQuery(query));
      return;
    }
    renderQuery(query);
  });

  document.addEventListener('keydown', (event) => {
    const meta = event.metaKey || event.ctrlKey;
    if (meta && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      isOpen() ? close() : open();
      return;
    }
    if (event.key === '/' && !isOpen()) {
      const target = event.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable;
      if (!typing) {
        event.preventDefault();
        open();
      }
      return;
    }
    if (!isOpen()) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(activeIndex + 1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex - 1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const rows = [...results!.querySelectorAll<HTMLElement>('.palette__item')];
      const target = rows[activeIndex] ?? rows[0];
      if (target) go(target.dataset.href ?? '');
    }
  });

  // 索引加载完成后再补一次默认列表
  void loadIndex().then(() => {
    if (isOpen() && !input.value) renderDefault();
  });
}
