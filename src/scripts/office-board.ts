// 邮局状态表：筛选、排序、分页、详情抽屉、本地状态编辑与导出。

import { statusMeta, STATUS_ORDER, type Office, type StatusEvent } from '../lib/offices';
import { closeModal, copyText, downloadFile, openModal, toast, todayISO } from './ui';

const STORAGE_KEY = ["philately","offices","overrides","v1"].join(".");
const PAGE_SIZE = 30;

interface Store {
  version: 1;
  updatedAt: string;
  /** id → 覆盖后的完整网点（只存改过的） */
  modified: Record<string, Office>;
  /** 本地新增的网点 */
  added: Office[];
}

const emptyStore = (): Store => ({ version: 1, updatedAt: new Date().toISOString(), modified: {}, added: [] });

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      modified: parsed.modified ?? {},
      added: Array.isArray(parsed.added) ? parsed.added : [],
    };
  } catch {
    return emptyStore();
  }
}

function saveStore(store: Store) {
  store.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    toast('浏览器存储已满，改动没能保存', 'err');
  }
}

const tbody = document.getElementById('office-tbody');
const table = document.getElementById('office-table') as HTMLTableElement | null;
const emptyState = document.getElementById('office-empty');
const pager = document.getElementById('office-pager');
const searchInput = document.getElementById('office-search') as HTMLInputElement | null;
const provinceSelect = document.getElementById('office-province') as HTMLSelectElement | null;
const sortSelect = document.getElementById('office-sort') as HTMLSelectElement | null;
const statusFilter = document.getElementById('office-status-filter');
const shownLabel = document.getElementById('office-shown');
const localCount = document.getElementById('local-count');
const drawer = document.getElementById('office-drawer');
const scrim = document.getElementById('office-scrim');
const editorModal = document.getElementById('editor-modal');
const changesModal = document.getElementById('changes-modal');
const editorForm = document.getElementById('editor-form') as HTMLFormElement | null;

if (tbody && table) {
  const store = loadStore();
  const baseRows = new Map<string, Office>();

  for (const row of [...tbody.querySelectorAll<HTMLTableRowElement>('.office-row')]) {
    baseRows.set(row.dataset.id!, readRow(row));
  }

  let records = new Map<string, Office>(baseRows);
  let filtered: string[] = [];
  let page = 1;
  let activeId: string | null = null;

  // ---------- 行读写 ----------

  function readRow(row: HTMLTableRowElement): Office {
    let history: StatusEvent[] = [];
    try {
      history = JSON.parse(row.dataset.history || '[]') as StatusEvent[];
    } catch {
      history = [];
    }
    return {
      id: row.dataset.id!,
      name: row.dataset.name ?? '',
      province: row.dataset.province ?? '',
      city: row.dataset.city ?? '',
      county: row.dataset.county ?? '',
      postcode: row.dataset.postcode ?? '',
      address: row.dataset.address ?? '',
      status: (row.dataset.status ?? '营业') as Office['status'],
      since: row.dataset.since ?? '',
      note: row.dataset.note ?? '',
      history,
    };
  }

  function chipHtml(status: string): string {
    const meta = statusMeta(status);
    return `<span class="chip chip--${meta.tone}" title="${meta.desc}"><i class="chip__dot" aria-hidden="true"></i>${meta.label}</span>`;
  }

  function rowHtml(office: Office): string {
    return `<td>
      <div class="cell-name"><span class="dot" aria-hidden="true"></span>${office.name}</div>
      <div class="cell-sub">${[office.province, office.city, office.county].filter(Boolean).join(' / ')}</div>
    </td>
    <td class="mono">${office.postcode}</td>
    <td>${chipHtml(office.status)}</td>
    <td class="mono">${office.since}</td>
    <td>
      <div class="cell-addr" title="${office.address}">${office.address}</div>
      ${office.note ? `<div class="cell-sub">${office.note}</div>` : ''}
    </td>`;
  }

  function rowFrom(office: Office): HTMLTableRowElement {
    const row = document.createElement('tr');
    row.className = 'office-row';
    row.tabIndex = 0;
    row.dataset.id = office.id;
    row.dataset.name = office.name;
    row.dataset.province = office.province;
    row.dataset.city = office.city;
    row.dataset.county = office.county;
    row.dataset.postcode = office.postcode;
    row.dataset.status = office.status;
    row.dataset.since = office.since;
    row.dataset.address = office.address;
    row.dataset.note = office.note ?? '';
    row.dataset.history = JSON.stringify(office.history ?? []);
    row.innerHTML = rowHtml(office);
    return row;
  }

  function applyRecord(office: Office) {
    records.set(office.id, office);
    const row = tbody!.querySelector<HTMLTableRowElement>(`tr[data-id="${office.id}"]`);
    if (row) {
      row.dataset.name = office.name;
      row.dataset.province = office.province;
      row.dataset.city = office.city;
      row.dataset.county = office.county;
      row.dataset.postcode = office.postcode;
      row.dataset.status = office.status;
      row.dataset.since = office.since;
      row.dataset.address = office.address;
      row.dataset.note = office.note ?? '';
      row.dataset.history = JSON.stringify(office.history ?? []);
      row.innerHTML = rowHtml(office);
    } else {
      tbody!.appendChild(rowFrom(office));
    }
  }

  // ---------- 筛选与排序 ----------

  function haystack(office: Office): string {
    return [office.name, office.province, office.city, office.county, office.address, office.postcode, office.note, office.status]
      .join(' ')
      .toLowerCase();
  }

  function currentQuery(): string {
    return (searchInput?.value ?? '').trim().toLowerCase();
  }

  function activeStatus(): string {
    return statusFilter?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.dataset.status ?? '';
  }

  function computeFiltered(): string[] {
    const tokens = currentQuery().split(/\s+/).filter(Boolean);
    const province = provinceSelect?.value ?? '';
    const status = activeStatus();

    const list = [...records.values()].filter((office) => {
      if (province && office.province !== province) return false;
      if (status && office.status !== status) return false;
      if (!tokens.length) return true;
      const text = haystack(office);
      return tokens.every((token) => text.includes(token));
    });

    const sort = sortSelect?.value ?? 'region';
    list.sort((a, b) => {
      switch (sort) {
        case 'name':
          return a.name.localeCompare(b.name, 'zh-Hans-CN');
        case 'since-desc':
          return b.since.localeCompare(a.since) || a.name.localeCompare(b.name, 'zh-Hans-CN');
        case 'since-asc':
          return a.since.localeCompare(b.since) || a.name.localeCompare(b.name, 'zh-Hans-CN');
        default:
          return (
            a.province.localeCompare(b.province, 'zh-Hans-CN') ||
            a.city.localeCompare(b.city, 'zh-Hans-CN') ||
            a.name.localeCompare(b.name, 'zh-Hans-CN')
          );
      }
    });

    return list.map((office) => office.id);
  }

  function renderPager(total: number) {
    if (!pager) return;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    page = Math.min(page, pages);
    const start = total ? (page - 1) * PAGE_SIZE + 1 : 0;
    const end = Math.min(total, page * PAGE_SIZE);

    const numbers: (number | '…')[] = [];
    const push = (value: number | '…') => numbers.push(value);
    if (pages <= 7) {
      for (let i = 1; i <= pages; i++) push(i);
    } else {
      push(1);
      if (page > 3) push('…');
      for (let i = Math.max(2, page - 1); i <= Math.min(pages - 1, page + 1); i++) push(i);
      if (page < pages - 2) push('…');
      push(pages);
    }

    pager.innerHTML = `
      <button type="button" data-page="prev" ${page <= 1 ? 'disabled' : ''} aria-label="上一页">←</button>
      ${numbers
        .map((item) =>
          item === '…'
            ? '<span class="info">…</span>'
            : `<button type="button" data-page="${item}" ${item === page ? 'aria-current="page"' : ''}>${item}</button>`,
        )
        .join('')}
      <button type="button" data-page="next" ${page >= pages ? 'disabled' : ''} aria-label="下一页">→</button>
      <span class="info">${start}–${end} / 共 ${total} 条</span>`;
  }

  function render() {
    filtered = computeFiltered();
    const start = (page - 1) * PAGE_SIZE;
    const visible = new Set(filtered.slice(start, start + PAGE_SIZE));

    // 按排序结果重排行
    const fragment = document.createDocumentFragment();
    for (const id of filtered) {
      const row = tbody!.querySelector<HTMLTableRowElement>(`tr[data-id="${id}"]`);
      if (row) fragment.appendChild(row);
    }
    tbody!.appendChild(fragment);

    for (const row of tbody!.querySelectorAll<HTMLTableRowElement>('.office-row')) {
      row.hidden = !visible.has(row.dataset.id!);
    }

    if (emptyState) emptyState.hidden = filtered.length > 0;
    if (shownLabel) shownLabel.textContent = String(filtered.length);
    renderPager(filtered.length);
    renderStats();
    renderLocalCount();
  }

  function renderStats() {
    const all = [...records.values()];
    const counts = new Map<string, number>();
    for (const office of all) counts.set(office.status, (counts.get(office.status) ?? 0) + 1);

    const set = (key: string, value: number) => {
      const el = document.querySelector<HTMLElement>(`[data-stat="${key}"]`);
      if (el) el.textContent = String(value);
    };

    set('total', all.length);
    set('open', counts.get('营业') ?? 0);
    set(
      'closed',
      all.filter((office) => ['暂停', '装修中', '临时停业'].includes(office.status)).length,
    );
    set('gone', all.filter((office) => ['已撤销', '更名'].includes(office.status)).length);

    const totalEl = statusFilter?.querySelector<HTMLElement>('[data-count="total"]');
    if (totalEl) totalEl.textContent = String(all.length);
    for (const [status, count] of counts) {
      const el = statusFilter?.querySelector<HTMLElement>(`[data-count="${status}"]`);
      if (el) el.textContent = String(count);
    }
    for (const status of STATUS_ORDER) {
      if (!counts.has(status)) {
        const el = statusFilter?.querySelector<HTMLElement>(`[data-count="${status}"]`);
        if (el) el.textContent = '0';
      }
    }
  }

  function renderLocalCount() {
    const count = Object.keys(store.modified).length + store.added.length;
    if (localCount) localCount.textContent = String(count);
  }

  // ---------- 详情抽屉 ----------

  function historyHtml(office: Office): string {
    if (!office.history.length) {
      return '<p class="small muted">还没有状态变更记录。</p>';
    }
    return `<ul class="timeline">${office.history
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(
        (event) => `<li>
          <time>${event.date}</time>
          <strong>${event.status}</strong>
          ${event.note ? `<div class="small muted">${event.note}</div>` : ''}
        </li>`,
      )
      .join('')}</ul>`;
  }

  function openDrawer(id: string) {
    const office = records.get(id);
    if (!office || !drawer || !scrim) return;
    activeId = id;

    const title = drawer.querySelector<HTMLElement>('#drawer-title');
    const region = drawer.querySelector<HTMLElement>('#drawer-region');
    const body = drawer.querySelector<HTMLElement>('#drawer-body');
    const revert = drawer.querySelector<HTMLButtonElement>('[data-drawer-revert]');
    const kicker = drawer.querySelector<HTMLElement>('#drawer-kicker');

    if (title) title.textContent = office.name;
    if (region) region.textContent = [office.province, office.city, office.county].filter(Boolean).join(' / ');
    if (kicker) kicker.textContent = store.added.some((item) => item.id === office.id) ? '本地新增网点' : '网点详情';
    if (revert) revert.hidden = !store.modified[office.id] && !store.added.some((item) => item.id === office.id);

    if (body) {
      body.innerHTML = `
        <div class="row" style="margin-bottom:16px">
          ${chipHtml(office.status)}
          <span class="chip">生效 ${office.since}</span>
          ${office.postcode ? `<span class="chip chip--muted mono">${office.postcode}</span>` : ''}
        </div>
        <dl class="spec-list" style="border-top:0">
          <div><dt>地址</dt><dd>${office.address || '—'}</dd></div>
          <div><dt>省级行政区</dt><dd>${office.province || '—'}</dd></div>
          <div><dt>市 / 州</dt><dd>${office.city || '—'}</dd></div>
          <div><dt>区 / 县</dt><dd>${office.county || '—'}</dd></div>
          <div><dt>备注</dt><dd>${office.note || '—'}</dd></div>
          <div><dt>状态说明</dt><dd>${statusMeta(office.status).desc}</dd></div>
        </dl>
        <div class="divider-label">状态历史</div>
        ${historyHtml(office)}`;
    }

    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    scrim.classList.add('is-open');
    document.body.classList.add('is-locked');
  }

  function closeDrawer() {
    if (!drawer || !scrim) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    activeId = null;
  }

  // ---------- 编辑弹窗 ----------

  function fillEditor(office?: Office) {
    if (!editorForm) return;
    const form = editorForm;
    const setValue = (name: string, value: string) => {
      const field = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
      if (field) field.value = value;
    };

    const title = document.getElementById('editor-title');
    if (title) title.textContent = office ? '更新邮局状态' : '新增网点';

    setValue('id', office?.id ?? '');
    setValue('name', office?.name ?? '');
    setValue('province', office?.province ?? '');
    setValue('city', office?.city ?? '');
    setValue('county', office?.county ?? '');
    setValue('postcode', office?.postcode ?? '');
    setValue('address', office?.address ?? '');
    setValue('status', office?.status ?? '营业');
    setValue('since', office?.since ?? todayISO());
    setValue('note', office?.note ?? '');
  }

  function openEditor(office?: Office) {
    if (!editorModal) return;
    fillEditor(office);
    openModal(editorModal);
  }

  function submitEditor(event: Event) {
    event.preventDefault();
    if (!editorForm || !editorModal) return;

    const formData = new FormData(editorForm);
    const id = String(formData.get('id') || '');
    const name = String(formData.get('name') || '').trim();
    const province = String(formData.get('province') || '').trim();
    const since = String(formData.get('since') || '').trim();
    const status = String(formData.get('status') || '营业') as Office['status'];

    if (!name || !province || !since) {
      toast('网点名称、省级行政区与生效日期都是必填项', 'err');
      return;
    }

    const note = String(formData.get('note') || '').trim();
    const previous = id ? records.get(id) : undefined;
    const statusChanged = !previous || previous.status !== status || previous.since !== since;

    const office: Office = {
      id: id || `local-${Date.now().toString(36)}`,
      name,
      province,
      city: String(formData.get('city') || '').trim(),
      county: String(formData.get('county') || '').trim(),
      postcode: String(formData.get('postcode') || '').trim(),
      address: String(formData.get('address') || '').trim(),
      status,
      since,
      note,
      history: previous?.history ? [...previous.history] : [],
    };

    if (statusChanged) {
      office.history.push({ date: since, status, note });
    } else if (office.history.length && note) {
      office.history[office.history.length - 1] = { ...office.history[office.history.length - 1], note };
    }

    const isNew = !previous;
    if (isNew) {
      store.added = [...store.added.filter((item) => item.id !== office.id), office];
    } else {
      store.modified[office.id] = office;
    }
    saveStore(store);

    applyRecord(office);
    closeModal(editorModal);
    render();
    toast(isNew ? `已新增「${office.name}」，仅保存在本机` : `已更新「${office.name}」的状态`, 'ok');
    if (activeId === office.id) openDrawer(office.id);
  }

  function revertOffice(id: string) {
    const base = baseRows.get(id);
    delete store.modified[id];
    store.added = store.added.filter((item) => item.id !== id);
    saveStore(store);

    if (base) {
      records.set(id, base);
      const row = tbody!.querySelector<HTMLTableRowElement>(`tr[data-id="${id}"]`);
      if (row) {
        row.dataset.status = base.status;
        row.dataset.since = base.since;
        row.dataset.note = base.note ?? '';
        row.dataset.history = JSON.stringify(base.history);
        row.innerHTML = rowHtml(base);
      }
    } else {
      records.delete(id);
      tbody!.querySelector(`tr[data-id="${id}"]`)?.remove();
    }

    closeDrawer();
    render();
    toast('已撤销本地改动', 'ok');
  }

  // ---------- 本地改动列表 ----------

  function renderChanges() {
    const list = document.getElementById('changes-list');
    if (!list) return;

    const entries = [...Object.values(store.modified), ...store.added];
    if (!entries.length) {
      list.innerHTML = '<p class="small muted" style="margin:0">还没有本地改动。打开任一网点，点「更新状态」即可。</p>';
      return;
    }

    list.innerHTML = entries
      .map(
        (office) => `<div class="row" style="justify-content:space-between;border:1px solid var(--line);border-radius:8px;padding:8px 10px">
          <div style="min-width:0">
            <div style="font-size:.86rem">${office.name} ${chipHtml(office.status)}</div>
            <div class="cell-sub">${[office.province, office.city, office.county].filter(Boolean).join(' / ')} · ${office.since}</div>
          </div>
          <button class="btn btn--quiet btn--sm" type="button" data-revert="${office.id}">撤销</button>
        </div>`,
      )
      .join('');
  }

  async function exportData(asCopy = false) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}offices.json`, { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      const base = (await response.json()) as { snapshot: string; source: string; note: string; offices: Office[] };

      const merged = base.offices.map((office) => store.modified[office.id] ?? office).concat(store.added);
      const payload = {
        ...base,
        updatedAt: new Date().toISOString(),
        note: `${base.note}（含 ${Object.keys(store.modified).length} 条本地修改、${store.added.length} 条本地新增）`,
        offices: merged,
      };
      const text = JSON.stringify(payload, null, 2);

      if (asCopy) {
        await copyText(text);
        toast('已复制合并后的 JSON', 'ok');
      } else {
        downloadFile(`offices-${todayISO()}.json`, text);
        toast(`已导出 ${merged.length} 条网点数据`, 'ok');
      }
    } catch {
      toast('导出失败：读不到基线数据', 'err');
    }
  }

  async function importFile(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as { offices?: Office[] };
      if (!Array.isArray(parsed.offices)) throw new Error('缺少 offices 数组');
      let count = 0;
      for (const office of parsed.offices) {
        if (!office?.id || !office.name) continue;
        if (records.has(office.id)) {
          store.modified[office.id] = { ...records.get(office.id)!, ...office, history: office.history ?? [] };
        } else {
          store.added = [...store.added.filter((item) => item.id !== office.id), office];
        }
        applyRecord({ ...office, history: office.history ?? [] });
        count++;
      }
      saveStore(store);
      render();
      renderChanges();
      toast(`已导入 ${count} 条网点`, 'ok');
    } catch {
      toast('导入失败：不是有效的 offices.json', 'err');
    }
  }

  // ---------- 事件绑定 ----------

  searchInput?.addEventListener('input', () => {
    page = 1;
    render();
  });

  provinceSelect?.addEventListener('change', () => {
    page = 1;
    render();
  });

  sortSelect?.addEventListener('change', () => {
    page = 1;
    render();
  });

  statusFilter?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-status]');
    if (!button) return;
    statusFilter.querySelectorAll('[aria-pressed]').forEach((el) => el.setAttribute('aria-pressed', 'false'));
    button.setAttribute('aria-pressed', 'true');
    page = 1;
    render();
  });

  pager?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-page]');
    if (!button || button.disabled) return;
    const value = button.dataset.page!;
    if (value === 'prev') page = Math.max(1, page - 1);
    else if (value === 'next') page = page + 1;
    else page = Number(value);
    render();
    pager.scrollIntoView({ block: 'nearest' });
  });

  tbody.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLTableRowElement>('.office-row');
    if (row) openDrawer(row.dataset.id!);
  });

  tbody.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const row = (event.target as HTMLElement).closest<HTMLTableRowElement>('.office-row');
    if (!row) return;
    event.preventDefault();
    openDrawer(row.dataset.id!);
  });

  scrim?.addEventListener('click', closeDrawer);
  document.querySelectorAll('[data-drawer-close]').forEach((btn) => btn.addEventListener('click', closeDrawer));
  drawer?.querySelector('[data-drawer-edit]')?.addEventListener('click', () => {
    if (!activeId) return;
    const office = records.get(activeId);
    if (office) openEditor(office);
  });
  drawer?.querySelector('[data-drawer-revert]')?.addEventListener('click', () => {
    if (activeId) revertOffice(activeId);
  });

  document.querySelectorAll('[data-open-add]').forEach((btn) =>
    btn.addEventListener('click', () => openEditor()),
  );
  document.querySelectorAll('[data-open-changes]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (!changesModal) return;
      renderChanges();
      openModal(changesModal);
    }),
  );
  document.querySelectorAll('[data-changes-close]').forEach((btn) =>
    btn.addEventListener('click', () => changesModal && closeModal(changesModal)),
  );
  document.querySelectorAll('[data-editor-close]').forEach((btn) =>
    btn.addEventListener('click', () => editorModal && closeModal(editorModal)),
  );

  document.querySelectorAll('[data-export]').forEach((btn) =>
    btn.addEventListener('click', () => void exportData(false)),
  );
  document.querySelector('[data-copy]')?.addEventListener('click', () => void exportData(true));

  const importInput = document.getElementById('import-file') as HTMLInputElement | null;
  importInput?.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (file) void importFile(file);
    importInput.value = '';
  });

  document.querySelector('[data-reset]')?.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  });

  changesModal?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-revert]');
    if (!button) return;
    const id = button.dataset.revert!;
    revertOffice(id);
    renderChanges();
  });

  editorForm?.addEventListener('submit', submitEditor);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (editorModal?.classList.contains('is-open')) {
      closeModal(editorModal);
      return;
    }
    if (changesModal?.classList.contains('is-open')) {
      closeModal(changesModal);
      return;
    }
    if (drawer?.classList.contains('is-open')) closeDrawer();
  });

  // ---------- 初始化 ----------

  for (const office of [...Object.values(store.modified), ...store.added]) {
    applyRecord(office);
  }

  render();
  if (Object.keys(store.modified).length + store.added.length > 0) {
    toast(`已应用 ${Object.keys(store.modified).length + store.added.length} 条本地改动（只在本机可见）`);
  }

  const initialQuery = new URLSearchParams(window.location.search).get('q');
  if (initialQuery && searchInput) {
    searchInput.value = initialQuery;
    render();
  }
}
