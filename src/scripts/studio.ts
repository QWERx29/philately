// 写作台：Markdown 编辑、实时预览、本地草稿、导出与 GitHub API 发布。

import { countText, renderMarkdown } from '../lib/markdown';
import { closeModal, copyText, downloadFile, openModal, toast, todayISO } from './ui';

interface DraftMeta {
  title: string;
  slug: string;
  date: string;
  cover: string;
  abstracts: string;
  tags: string[];
  body: string;
}

interface Draft extends DraftMeta {
  id: string;
  sourceId: string;
  updatedAt: string;
}

interface PublishedPost extends DraftMeta {
  id: string;
  href: string;
  draft: boolean;
}

const DRAFTS_KEY = ['philately', 'studio', 'drafts', 'v1'].join('.');
const GH_KEY = ['philately', 'studio', 'github'].join('.');
const base = import.meta.env.BASE_URL;

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);
const $$ = <T extends HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];

const els = {
  title: $('#f-title') as HTMLInputElement | null,
  slug: $('#f-slug') as HTMLInputElement | null,
  date: $('#f-date') as HTMLInputElement | null,
  cover: $('#f-cover') as HTMLInputElement | null,
  abstracts: $('#f-abstracts') as HTMLTextAreaElement | null,
  tags: $('#f-tags') as HTMLElement | null,
  tagInput: $('#f-tags-input') as HTMLInputElement | null,
  body: $('#f-body') as HTMLTextAreaElement | null,
  preview: $('#preview'),
  reading: $('[data-reading]'),
  count: $('[data-count]'),
  saved: $('[data-saved]'),
  list: $('#studio-list'),
  filter: $('#studio-filter') as HTMLInputElement | null,
  draftCount: $('#draft-count'),
  publishModal: $('#publish-modal'),
  apiStatus: $('#api-status'),
};

if (els.body && els.title) {
  let tags: string[] = [];
  let currentDraftId = '';
  let sourceId = '';
  let published: PublishedPost[] = [];
  let activeTab: 'published' | 'drafts' = 'published';
  let dirty = false;
  let saveTimer = 0;

  // ---------- 草稿存取 ----------

  function loadDrafts(): Draft[] {
    try {
      const raw = localStorage.getItem(DRAFTS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Draft[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeDrafts(drafts: Draft[]) {
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
    } catch {
      toast('浏览器存储已满，草稿没能保存', 'err');
    }
    renderDraftCount();
  }

  function upsertDraft(silent = false) {
    const meta = readForm();
    if (!meta.title.trim() && !meta.body.trim()) {
      if (!silent) toast('标题和正文都是空的，没什么可保存的', 'err');
      return;
    }

    const drafts = loadDrafts();
    const id = currentDraftId || `d-${Date.now().toString(36)}`;
    const draft: Draft = { ...meta, id, sourceId, updatedAt: new Date().toISOString() };
    const index = drafts.findIndex((item) => item.id === id);
    if (index >= 0) drafts[index] = draft;
    else drafts.unshift(draft);
    currentDraftId = id;

    writeDrafts(drafts);
    dirty = false;
    if (els.saved) els.saved.textContent = `已保存 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
    if (activeTab === 'drafts') renderList();
    if (!silent) toast('草稿已保存到本机', 'ok');
  }

  function scheduleSave() {
    dirty = true;
    if (els.saved) els.saved.textContent = '有未保存改动';
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => upsertDraft(true), 900);
  }

  function renderDraftCount() {
    if (els.draftCount) els.draftCount.textContent = String(loadDrafts().length);
  }

  // ---------- 表单 ----------

  function readForm(): DraftMeta {
    return {
      title: els.title!.value.trim(),
      slug: els.slug!.value.trim(),
      date: els.date!.value,
      cover: els.cover!.value.trim(),
      abstracts: els.abstracts!.value.trim(),
      tags: [...tags],
      body: els.body!.value,
    };
  }

  function writeForm(meta: Partial<DraftMeta>) {
    if (meta.title !== undefined) els.title!.value = meta.title;
    if (meta.slug !== undefined) els.slug!.value = meta.slug;
    if (meta.date !== undefined) els.date!.value = meta.date;
    if (meta.cover !== undefined) els.cover!.value = meta.cover;
    if (meta.abstracts !== undefined) els.abstracts!.value = meta.abstracts;
    if (meta.body !== undefined) els.body!.value = meta.body;
    if (meta.tags) {
      tags = [...meta.tags];
      renderTags();
    }
    updatePreview();
    updatePublishTarget();
  }

  function renderTags() {
    if (!els.tags) return;
    const input = els.tagInput;
    els.tags.querySelectorAll('.chip').forEach((chip) => chip.remove());
    for (const tag of tags) {
      const chip = document.createElement('span');
      chip.className = 'chip chip--accent';
      chip.dataset.tag = tag;
      chip.innerHTML = `${tag} <button type="button" aria-label="移除 ${tag}">×</button>`;
      chip.querySelector('button')?.addEventListener('click', () => {
        tags = tags.filter((item) => item !== tag);
        renderTags();
        scheduleSave();
      });
      els.tags.insertBefore(chip, input);
    }
  }

  function addTag(value: string) {
    const tag = value.trim().replace(/[,，]/g, '');
    if (!tag || tags.includes(tag)) return;
    tags = [...tags, tag];
    renderTags();
    scheduleSave();
  }

  // ---------- 预览 ----------

  function updatePreview() {
    const body = els.body!.value;
    if (els.preview) {
      els.preview.innerHTML = body.trim()
        ? renderMarkdown(body)
        : '<p class="muted">预览会出现在这里。</p>';
    }
    const stats = countText(body);
    if (els.count) els.count.textContent = `${stats.chars} 字`;
    if (els.reading) els.reading.textContent = `约 ${stats.readingMinutes} 分钟`;
  }

  // ---------- 列表 ----------

  function renderDraftCountIfAny() {
    renderDraftCount();
  }

  function renderList() {
    if (!els.list) return;
    const keyword = (els.filter?.value ?? '').trim().toLowerCase();
    const match = (title: string) => !keyword || title.toLowerCase().includes(keyword);

    if (activeTab === 'published') {
      const items = published.filter((post) => match(post.title));
      els.list.innerHTML = items.length
        ? items
            .map(
              (post) => `<button class="studio__item" type="button" data-post="${post.id}">
                <strong>${escape(post.title)}</strong>
                <span>${post.date || '无日期'}${post.draft ? ' · 草稿' : ''}</span>
              </button>`,
            )
            .join('')
        : '<div class="empty" style="padding:28px 16px">没有已发布文章</div>';
      return;
    }

    const drafts = loadDrafts().filter((draft) => match(draft.title || '未命名'));
    els.list.innerHTML = drafts.length
      ? drafts
          .map(
            (draft) => `<button class="studio__item${draft.id === currentDraftId ? ' is-active' : ''}" type="button" data-draft="${draft.id}">
              <strong>${escape(draft.title || '未命名草稿')}</strong>
              <span>${new Date(draft.updatedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}${draft.sourceId ? ' · 改自已发布' : ' · 新稿'}</span>
            </button>`,
          )
          .join('')
      : '<div class="empty" style="padding:28px 16px">还没有草稿</div>';
  }

  function escape(text: string): string {
    return text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch);
  }

  function loadPublished(id: string) {
    const post = published.find((item) => item.id === id);
    if (!post) return;
    sourceId = post.id;
    currentDraftId = '';
    writeForm({ ...post, slug: post.slug || post.id });
    if (els.saved) els.saved.textContent = '已载入已发布文章';
    dirty = false;
    renderList();
    toast(`已载入《${post.title}》，修改后建议另存为草稿再发布`);
  }

  function loadDraft(id: string) {
    const draft = loadDrafts().find((item) => item.id === id);
    if (!draft) return;
    currentDraftId = draft.id;
    sourceId = draft.sourceId;
    writeForm(draft);
    if (els.saved) els.saved.textContent = `草稿保存于 ${new Date(draft.updatedAt).toLocaleString('zh-CN')}`;
    dirty = false;
    renderList();
  }

  function newDoc() {
    currentDraftId = '';
    sourceId = '';
    tags = [];
    writeForm({ title: '', slug: '', date: todayISO(), cover: '', abstracts: '', body: '', tags: [] });
    renderTags();
    dirty = false;
    if (els.saved) els.saved.textContent = '新稿';
    els.title.focus();
    if (activeTab !== 'drafts') switchTab('drafts');
    renderList();
  }

  function switchTab(tab: 'published' | 'drafts') {
    activeTab = tab;
    $$('[data-tab]').forEach((btn) => btn.setAttribute('aria-selected', String(btn.dataset.tab === tab)));
    renderList();
  }

  // ---------- 生成 Markdown ----------

  function frontmatter(meta: DraftMeta): string {
    const lines = ['---', `title: ${meta.title}`, `date: ${meta.date || todayISO()}`];
    if (meta.tags.length) {
      lines.push('tags:');
      for (const tag of meta.tags) lines.push(`  - ${tag}`);
    }
    if (meta.abstracts) lines.push(`abstracts: ${meta.abstracts}`);
    if (meta.cover) lines.push(`cover: ${meta.cover}`);
    lines.push('---', '');
    return lines.join('\n');
  }

  function buildMarkdown(): string {
    const meta = readForm();
    return `${frontmatter(meta)}${meta.body.replace(/^\s+/, '')}\n`;
  }

  function targetPath(): string {
    const meta = readForm();
    const slug = meta.slug || 'untitled';
    return `src/content/posts/${slug}.md`;
  }

  function updatePublishTarget() {
    const meta = readForm();
    const path = targetPath();
    const el = $('[data-target-path]');
    if (el) el.textContent = path;
    const file = $('[data-target-file]');
    if (file) file.textContent = `${meta.slug || 'untitled'}.md`;
    const size = $('[data-target-size]');
    if (size) size.textContent = `${new Blob([buildMarkdown()]).size} B`;
    const ghPath = $('#gh-path') as HTMLInputElement | null;
    if (ghPath) ghPath.value = path;
    const ghMessage = $('#gh-message') as HTMLInputElement | null;
    if (ghMessage && !ghMessage.value) ghMessage.placeholder = `post: ${meta.title || '新增文章'}`;
  }

  function validate(): string | null {
    const meta = readForm();
    if (!meta.title) return '标题不能为空';
    if (!/^[A-Za-z0-9_-]+$/.test(meta.slug)) return '文件名只能用字母、数字、短横线和下划线';
    if (!meta.date) return '请填写发行日期';
    if (!meta.body.trim()) return '正文不能为空';
    return null;
  }

  // ---------- 插入片段 ----------

  function insertAtCursor(text: string) {
    const area = els.body!;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    area.value = `${area.value.slice(0, start)}${text}${area.value.slice(end)}`;
    area.selectionStart = area.selectionEnd = start + text.length;
    area.focus();
    updatePreview();
    scheduleSave();
  }

  // ---------- 发布 ----------

  function openPublish() {
    const error = validate();
    if (error) {
      toast(error, 'err');
      return;
    }
    updatePublishTarget();
    if (els.publishModal) openModal(els.publishModal);
  }

  function switchPublishTab(tab: 'file' | 'api') {
    $$('[data-publish-tab]').forEach((btn) => btn.setAttribute('aria-selected', String(btn.dataset.publishTab === tab)));
    $$<HTMLElement>('[data-publish-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.publishPanel !== tab;
    });
  }

  function toBase64(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  async function submitToGitHub() {
    const owner = ($('#gh-owner') as HTMLInputElement).value.trim();
    const repo = ($('#gh-repo') as HTMLInputElement).value.trim();
    const branch = ($('#gh-branch') as HTMLInputElement).value.trim() || 'main';
    const token = ($('#gh-token') as HTMLInputElement).value.trim();
    const message = ($('#gh-message') as HTMLInputElement).value.trim() || `post: ${readForm().title}`;
    const remember = ($('#gh-remember') as HTMLInputElement).checked;
    const path = targetPath();

    if (!owner || !repo) return setApiStatus('仓库所有者与仓库名都要填', 'err');
    if (!token) return setApiStatus('需要一枚有 contents:write 权限的 token', 'err');

    const error = validate();
    if (error) return setApiStatus(error, 'err');

    if (remember) localStorage.setItem(GH_KEY, JSON.stringify({ owner, repo, branch, token }));
    else localStorage.removeItem(GH_KEY);

    setApiStatus('正在读取仓库状态…', '');
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const api = `https://api.github.com/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;

    try {
      let sha: string | undefined;
      const head = await fetch(`${api}?ref=${encodeURIComponent(branch)}`, { headers });
      if (head.ok) {
        const info = (await head.json()) as { sha?: string };
        sha = info.sha;
      } else if (head.status !== 404) {
        throw new Error(`读取文件失败：HTTP ${head.status}`);
      }

      setApiStatus(sha ? '文件已存在，将覆盖并生成新提交…' : '文件不存在，将新建…', '');
      const response = await fetch(api, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          content: toBase64(buildMarkdown()),
          branch,
          ...(sha ? { sha } : {}),
        }),
      });

      if (!response.ok) {
        const detail = (await response.json().catch(() => ({}))) as { message?: string };
        const hint =
          response.status === 401
            ? 'token 无效或已过期'
            : response.status === 403
              ? '权限不足或触发限流'
              : response.status === 409
                ? '冲突：文件刚被改动过，请重试'
                : detail.message || `HTTP ${response.status}`;
        throw new Error(hint);
      }

      const result = (await response.json()) as { commit?: { html_url?: string } };
      const link = result.commit?.html_url ?? `https://github.com/${owner}/${repo}/blob/${branch}/${path}`;
      setApiStatus(`已提交。${link}`, 'ok');
      toast('已提交到仓库，等待站点重建后生效', 'ok');
      upsertDraft(true);
    } catch (error) {
      setApiStatus(`提交失败：${(error as Error).message}`, 'err');
    }
  }

  function setApiStatus(message: string, kind: 'ok' | 'err' | '') {
    if (!els.apiStatus) return;
    els.apiStatus.innerHTML = `<span class="${kind}">${escape(message)}</span>`;
  }

  // ---------- 事件 ----------

  [els.title, els.slug, els.date, els.cover, els.abstracts].forEach((field) => {
    field?.addEventListener('input', () => {
      updatePreview();
      updatePublishTarget();
      scheduleSave();
    });
  });

  els.body.addEventListener('input', () => {
    updatePreview();
    scheduleSave();
  });

  els.body.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      insertAtCursor('  ');
    }
  });

  els.tagInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault();
      addTag(els.tagInput!.value);
      els.tagInput!.value = '';
    } else if (event.key === 'Backspace' && !els.tagInput!.value && tags.length) {
      tags = tags.slice(0, -1);
      renderTags();
    }
  });

  els.tagInput?.addEventListener('blur', () => {
    if (els.tagInput!.value.trim()) {
      addTag(els.tagInput!.value);
      els.tagInput!.value = '';
    }
  });

  els.filter?.addEventListener('input', renderList);

  $$('[data-tab]').forEach((btn) =>
    btn.addEventListener('click', () => switchTab(btn.dataset.tab as 'published' | 'drafts')),
  );

  els.list?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const post = target.closest<HTMLElement>('[data-post]');
    if (post) return loadPublished(post.dataset.post!);
    const draft = target.closest<HTMLElement>('[data-draft]');
    if (draft) return loadDraft(draft.dataset.draft!);
  });

  $$('[data-new]').forEach((btn) => btn.addEventListener('click', newDoc));
  $$('[data-save]').forEach((btn) => btn.addEventListener('click', () => upsertDraft(false)));
  $$('[data-publish]').forEach((btn) => btn.addEventListener('click', openPublish));
  $$('[data-publish-close]').forEach((btn) =>
    btn.addEventListener('click', () => els.publishModal && closeModal(els.publishModal)),
  );
  $$('[data-publish-tab]').forEach((btn) =>
    btn.addEventListener('click', () => switchPublishTab(btn.dataset.publishTab as 'file' | 'api')),
  );

  $$('[data-insert]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (btn.dataset.insert === 'table') {
        insertAtCursor('\n| 项目 | 内容 |\n| --- | --- |\n| 志号 |  |\n| 发行日期 |  |\n\n');
      } else {
        insertAtCursor('![票图说明](/images/example.png)\n');
      }
    }),
  );

  $$('[data-template]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const template = [
        '## 发行信息',
        '',
        '- 志号：',
        '- 发行日期：',
        '- 面值：',
        '- 齿孔：',
        '- 规格：',
        '',
        '## 背景',
        '',
        '写清楚这枚票为什么发行、图稿取自哪里。',
        '',
        '## 实寄与盖销',
        '',
        '记录首日封、原地或实际使用的地点与日期。',
        '',
        '> 引用一句发行公告或目录原文时，注明出处。',
        '',
      ].join('\n');
      insertAtCursor(template);
    }),
  );

  $('[data-download]')?.addEventListener('click', () => {
    const meta = readForm();
    downloadFile(`${meta.slug}.md`, buildMarkdown(), 'text/markdown');
    toast('已下载 Markdown 文件', 'ok');
  });

  $('[data-copy-md]')?.addEventListener('click', () => {
    void copyText(buildMarkdown()).then(() => toast('已复制全文', 'ok'));
  });

  $('[data-copy-path]')?.addEventListener('click', () => {
    void copyText(targetPath()).then(() => toast('已复制目标路径', 'ok'));
  });

  $('[data-submit-api]')?.addEventListener('click', () => void submitToGitHub());

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      upsertDraft(false);
    }
    if (event.key === 'Escape' && els.publishModal?.classList.contains('is-open')) {
      closeModal(els.publishModal);
    }
  });

  window.addEventListener('beforeunload', (event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  // ---------- 初始化 ----------

  renderTags();
  renderDraftCountIfAny();
  if (els.date && !els.date.value) els.date.value = todayISO();
  updatePreview();

  try {
    const saved = JSON.parse(localStorage.getItem(GH_KEY) ?? 'null') as
      | { owner: string; repo: string; branch: string; token: string }
      | null;
    if (saved) {
      ($('#gh-owner') as HTMLInputElement).value = saved.owner;
      ($('#gh-repo') as HTMLInputElement).value = saved.repo;
      ($('#gh-branch') as HTMLInputElement).value = saved.branch;
      ($('#gh-token') as HTMLInputElement).value = saved.token;
      ($('#gh-remember') as HTMLInputElement).checked = true;
    }
  } catch {
    /* 忽略损坏的本地配置 */
  }

  const drafts = loadDrafts();
  if (drafts.length) {
    currentDraftId = drafts[0].id;
    sourceId = drafts[0].sourceId;
    writeForm(drafts[0]);
    if (els.saved) els.saved.textContent = '已恢复上次草稿';
  }

  fetch(`${base}posts.json`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then((data: { items: PublishedPost[] }) => {
      published = data.items ?? [];
      renderList();
      if (!drafts.length && published.length) {
        toast(`已载入 ${published.length} 篇已发布文章，点左侧条目可以改`);
      }
    })
    .catch(() => {
      if (els.list) els.list.innerHTML = '<div class="empty" style="padding:28px 16px">文章索引载入失败</div>';
    });
}
