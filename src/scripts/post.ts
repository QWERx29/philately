// 文章页：阅读进度、目录、图片灯箱、复制链接。

import { slugify } from '../lib/markdown';
import { copyText, toast } from './ui';

const article = document.querySelector<HTMLElement>('[data-article]');
const progress = document.querySelector<HTMLElement>('[data-progress]');
const toc = document.querySelector<HTMLElement>('[data-toc]');
const tocList = document.querySelector<HTMLElement>('[data-toc-list]');
const lightbox = document.querySelector<HTMLElement>('[data-lightbox]');
const lightboxImg = document.querySelector<HTMLImageElement>('[data-lightbox-img]');
const lightboxCap = document.querySelector<HTMLElement>('[data-lightbox-cap]');

if (article) {
  // ---------- 标题 id 与目录 ----------

  const headings = [...article.querySelectorAll<HTMLElement>('h2, h3')];
  const used = new Map<string, number>();

  headings.forEach((heading) => {
    const text = (heading.textContent ?? '').trim();
    if (!text) return;
    let id = slugify(text) || 'section';
    const seen = used.get(id) ?? 0;
    used.set(id, seen + 1);
    if (seen) id = `${id}-${seen}`;
    heading.id = id;
  });

  if (toc && tocList && headings.length >= 2) {
    tocList.innerHTML = headings
      .map((heading) => {
        const level = Number(heading.tagName.slice(1));
        const cls = level >= 3 ? ' class="depth-3"' : '';
        return `<li${cls}><a href="#${encodeURIComponent(heading.id)}">${heading.textContent}</a></li>`;
      })
      .join('');
    toc.hidden = false;

    // 滚动时高亮当前小节
    const links = [...tocList.querySelectorAll<HTMLAnchorElement>('a')];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = `#${encodeURIComponent(entry.target.id)}`;
          links.forEach((link) => link.classList.toggle('is-active', link.getAttribute('href') === id));
        }
      },
      { rootMargin: '-96px 0px -70% 0px', threshold: 0 },
    );
    headings.forEach((heading) => observer.observe(heading));
  }

  // ---------- 阅读进度 ----------

  if (progress) {
    const update = () => {
      const rect = article.getBoundingClientRect();
      const total = rect.height - window.innerHeight * 0.5;
      const passed = Math.min(Math.max(-rect.top + window.innerHeight * 0.25, 0), Math.max(total, 1));
      progress.style.width = `${Math.round((passed / Math.max(total, 1)) * 100)}%`;
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
  }

  // ---------- 图片灯箱 ----------

  if (lightbox && lightboxImg && lightboxCap) {
    const open = (img: HTMLImageElement) => {
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt;
      lightboxCap.textContent = img.alt;
      lightbox.hidden = false;
      requestAnimationFrame(() => lightbox.classList.add('is-open'));
      document.body.classList.add('is-locked');
    };
    const close = () => {
      lightbox.classList.remove('is-open');
      document.body.classList.remove('is-locked');
      window.setTimeout(() => {
        lightbox.hidden = true;
        lightboxImg.src = '';
      }, 200);
    };

    article.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      img.style.cursor = 'zoom-in';
      img.addEventListener('click', () => open(img));
    });

    lightbox.addEventListener('click', (event) => {
      if (event.target === lightbox) close();
    });
    document.querySelector('[data-lightbox-close]')?.addEventListener('click', close);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && lightbox.classList.contains('is-open')) close();
    });
  }
}

// ---------- 复制链接 ----------

document.querySelector('[data-copy-link]')?.addEventListener('click', () => {
  void copyText(window.location.href).then(() => toast('链接已复制', 'ok'));
});
