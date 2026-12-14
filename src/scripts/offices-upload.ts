import {
  KIND_META,
  KIND_ORDER,
  parseReport,
  splitFrontmatter,
  type StatusReport,
} from '../lib/office-status';
import { copyText, downloadFile, toast } from './ui';

const GH_KEY = 'philately.office-report.github';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);

const fileInput = $('#report-file') as HTMLInputElement | null;
if (fileInput) init();

function init() {
  const drop = $('#drop') as HTMLLabelElement;
  const textarea = $('#report-text') as HTMLTextAreaElement;
  const hint = $('#parse-hint') as HTMLElement;
  const clear = $('#report-clear') as HTMLButtonElement;
  const dateInput = $('#report-date') as HTMLInputElement;
  const noteInput = $('#report-note') as HTMLInputElement;
  const previewFile = $('#preview-file') as HTMLElement;
  const previewCounts = $('#preview-counts') as HTMLElement;
  const previewBody = $('#preview-body') as HTMLElement;
  const copyBtn = $('#report-copy') as HTMLButtonElement;
  const downloadBtn = $('#report-download') as HTMLButtonElement;

  let raw = '';
  let report: StatusReport | null = null;
  let date = today();
  let fileName = '';

  const nameOf = (value: string) => value.replace(/^.*[\\/]/, '').replace(/\.md$/i, '');

  function setHint(text: string, tone: 'ok' | 'err' | '' = '') {
    hint.textContent = text;
    hint.dataset.tone = tone;
  }

  function markdown(): string {
    const { meta, body } = splitFrontmatter(raw);
    const keys = Object.keys(meta).filter((key) => key !== 'date' && key !== 'id');
    const head = [`date: ${date}`, ...keys.map((key) => `${key}: ${meta[key]}`)];
    const text = body.trim() ? `${body.trim()}\n` : '';
    return `---\n${head.join('\n')}\n---\n\n${text}`;
  }

  function fileNameFor(value: string) {
    return `office-status-${value.replace(/-/g, '')}.md`;
  }

  function render() {
    const hasContent = Boolean(report && report.total > 0) || Boolean(raw.trim());

    if (!raw.trim()) {
      previewFile.textContent = '—';
      previewCounts.innerHTML = '';
      previewBody.innerHTML = '<tr><td colspan="5" class="muted">还没有内容</td></tr>';
      copyBtn.disabled = true;
      downloadBtn.disabled = true;
      return;
    }

    fileName = fileNameFor(date);
    previewFile.textContent = fileName;

    const counts = report?.counts ?? { added: 0, changed: 0, renamed: 0, removed: 0, other: 0 };
    const chips = KIND_ORDER.filter((kind) => counts[kind] > 0).map(
      (kind) =>
        `<span class="chip ${KIND_META[kind].chip}">${KIND_META[kind].label} ${counts[kind]}</span>`,
    );
    const total = report?.total ?? 0;
    previewCounts.innerHTML = total
      ? `${chips.join('')}<span class="small muted" style="margin-left:4px">共 ${total} 条</span>`
      : '<span class="chip chip--muted">没解析出变化</span>';

    previewBody.innerHTML = '';
    if (report && report.total > 0) {
      for (const change of report.changes) {
        const tr = document.createElement('tr');
        const changeText =
          change.kind === 'renamed'
            ? `${change.formerName ?? '—'} → ${change.name}`
            : [change.from, change.to].filter(Boolean).join(' → ') || change.note || '—';
        tr.innerHTML = `
          <td><span class="chip ${KIND_META[change.kind].chip}">${KIND_META[change.kind].label}</span></td>
          <td class="cell-name">${escapeHtml(change.name)}</td>
          <td class="cell-sub">${escapeHtml(change.region || '—')}</td>
          <td>${escapeHtml(changeText)}</td>
          <td class="cell-sub">${escapeHtml(change.note ?? '')}</td>`;
        previewBody.appendChild(tr);
      }
    } else {
      previewBody.innerHTML = '<tr><td colspan="5" class="muted">没解析出变化，检查二级标题和表格列名</td></tr>';
    }

    copyBtn.disabled = !hasContent;
    downloadBtn.disabled = !hasContent;
  }

  function parse(value: string) {
    raw = value;
    report = raw.trim() ? parseReport(raw, nameOf(fileName || '')) : null;
    if (report?.date) {
      date = report.date.slice(0, 10);
      dateInput.value = date;
    }
    if (report) {
      setHint(`解析到 ${report.total} 条变化`, report.total ? 'ok' : 'err');
    } else {
      setHint('等待文件或内容', '');
    }
    render();
  }

  async function readFile(file: File) {
    if (!/\.md$/i.test(file.name)) {
      setHint('只认 .md 文件', 'err');
      toast('请选择 Markdown 文件', 'err');
      return;
    }
    const text = await file.text();
    const baseName = nameOf(file.name);
    const dateInName = baseName.match(/(\d{8})$/)?.[1];
    if (dateInName) {
      date = `${dateInName.slice(0, 4)}-${dateInName.slice(4, 6)}-${dateInName.slice(6, 8)}`;
    }
    textarea.value = text;
    raw = text;
    report = parseReport(text, baseName);
    if (report.date) date = report.date.slice(0, 10);
    dateInput.value = date;
    setHint(`已读取 ${file.name}，解析到 ${report.total} 条变化`, report.total ? 'ok' : 'err');
    render();
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) void readFile(file);
  });

  textarea.addEventListener('input', () => {
    const value = textarea.value;
    if (!value.trim()) {
      parse('');
      return;
    }
    parse(value);
  });

  clear.addEventListener('click', () => {
    textarea.value = '';
    fileInput.value = '';
    raw = '';
    report = null;
    date = today();
    dateInput.value = date;
    setHint('等待文件或内容', '');
    render();
  });

  dateInput.addEventListener('change', () => {
    date = dateInput.value || today();
    render();
  });

  ['dragenter', 'dragover'].forEach((event) =>
    drop.addEventListener(event, (e) => {
      e.preventDefault();
      drop.classList.add('drop--over');
    }),
  );
  ['dragleave', 'drop'].forEach((event) =>
    drop.addEventListener(event, (e) => {
      e.preventDefault();
      drop.classList.remove('drop--over');
    }),
  );
  drop.addEventListener('drop', (e) => {
    const file = (e as DragEvent).dataTransfer?.files?.[0];
    if (file) void readFile(file);
  });

  copyBtn.addEventListener('click', async () => {
    await copyText(markdown());
    toast('已复制，粘到 src/content/office-status/ 下保存');
  });

  downloadBtn.addEventListener('click', () => {
    if (!raw.trim()) return;
    downloadFile(fileNameFor(date), markdown(), 'text/markdown');
    toast(`已下载 ${fileNameFor(date)}`);
  });

  // —— GitHub 提交 ——
  const ghOwner = $('#gh-owner') as HTMLInputElement;
  const ghRepo = $('#gh-repo') as HTMLInputElement;
  const ghBranch = $('#gh-branch') as HTMLInputElement;
  const ghToken = $('#gh-token') as HTMLInputElement;
  const ghRemember = $('#gh-remember') as HTMLInputElement;
  const ghSubmit = $('#gh-submit') as HTMLButtonElement;
  const apiStatus = $('#api-status') as HTMLElement;

  try {
    const saved = JSON.parse(localStorage.getItem(GH_KEY) ?? 'null') as {
      owner?: string;
      repo?: string;
      branch?: string;
      token?: string;
    } | null;
    if (saved) {
      ghOwner.value = saved.owner ?? '';
      ghRepo.value = saved.repo ?? '';
      ghBranch.value = saved.branch ?? '';
      ghToken.value = saved.token ?? '';
      ghRemember.checked = true;
    }
  } catch {
    /* 忽略损坏的缓存 */
  }

  const setApiStatus = (text: string, tone: '' | 'ok' | 'err' = '') => {
    apiStatus.textContent = text;
    apiStatus.dataset.tone = tone;
  };

  const syncSubmitState = () => {
    ghSubmit.disabled = !(raw.trim() && ghOwner.value.trim() && ghRepo.value.trim() && ghToken.value.trim());
  };
  [ghOwner, ghRepo, ghToken].forEach((input) => input.addEventListener('input', syncSubmitState));
  textarea.addEventListener('input', syncSubmitState);
  syncSubmitState();

  ghSubmit.addEventListener('click', async () => {
    if (!raw.trim()) return setApiStatus('先选文件或粘贴内容', 'err');
    const owner = ghOwner.value.trim();
    const repo = ghRepo.value.trim();
    const branch = ghBranch.value.trim() || 'main';
    const token = ghToken.value.trim();
    if (!owner || !repo) return setApiStatus('仓库所有者和仓库名都要填', 'err');
    if (!token) return setApiStatus('需要一枚有 Contents: Read and write 权限的 token', 'err');

    if (ghRemember.checked) {
      localStorage.setItem(GH_KEY, JSON.stringify({ owner, repo, branch, token }));
    } else {
      localStorage.removeItem(GH_KEY);
    }

    const target = `src/content/office-status/${fileNameFor(date)}`;
    const message = noteInput.value.trim() || `office-status: ${date}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const api = `https://api.github.com/repos/${owner}/${repo}/contents/${target
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;

    ghSubmit.disabled = true;
    setApiStatus('正在检查仓库里的同名文件…', '');

    try {
      let sha: string | undefined;
      const head = await fetch(`${api}?ref=${encodeURIComponent(branch)}`, { headers });
      if (head.ok) {
        const info = (await head.json()) as { sha?: string };
        sha = info.sha;
      } else if (head.status !== 404) {
        throw new Error(`读取失败：HTTP ${head.status}`);
      }

      setApiStatus(sha ? '已有同名报告，将覆盖…' : '新建文件…', '');
      const response = await fetch(api, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          content: toBase64(markdown()),
          branch,
          ...(sha ? { sha } : {}),
        }),
      });

      if (!response.ok) {
        const detail = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(detail?.message ?? `HTTP ${response.status}`);
      }

      setApiStatus(`已提交 ${target}，等一次构建生效`, 'ok');
      toast('报告已提交到仓库');
    } catch (error) {
      setApiStatus(error instanceof Error ? error.message : '提交失败', 'err');
    } finally {
      syncSubmitState();
    }
  });

  dateInput.value = date;
  render();
}

function today() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function toBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[char] ?? char;
  });
}
