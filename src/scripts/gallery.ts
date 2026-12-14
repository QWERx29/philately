// 图鉴：标签筛选 + 灯箱（左右翻页）。

const items = [...document.querySelectorAll<HTMLButtonElement>('[data-gallery-item]')];
const chips = [...document.querySelectorAll<HTMLButtonElement>('[data-filter]')];
const countEl = document.querySelector<HTMLElement>('[data-gallery-count]');
const lightbox = document.querySelector<HTMLElement>('[data-lightbox]');
const lightboxImg = document.querySelector<HTMLImageElement>('[data-lightbox-img]');
const lightboxCap = document.querySelector<HTMLElement>('[data-lightbox-cap]');

let activeFilter = '*';
let visible: HTMLButtonElement[] = items;
let current = -1;

function applyFilter(filter: string) {
  activeFilter = filter;
  visible = items.filter((item) => {
    const tags = (item.dataset.tags ?? '').split(/\s+/);
    return filter === '*' || tags.includes(filter);
  });
  items.forEach((item) => {
    item.hidden = !visible.includes(item);
  });
  if (countEl) countEl.textContent = `${visible.length} 张`;
  chips.forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.filter === filter)));
}

chips.forEach((chip) =>
  chip.addEventListener('click', () => {
    applyFilter(chip.dataset.filter ?? '*');
    close();
  }),
);

function open(index: number) {
  if (!lightbox || !lightboxImg || !lightboxCap) return;
  const item = visible[index];
  if (!item) return;
  current = index;
  lightboxImg.src = item.dataset.full ?? '';
  lightboxImg.alt = item.dataset.caption ?? '';
  lightboxCap.textContent = item.dataset.caption ?? '';
  lightbox.hidden = false;
  requestAnimationFrame(() => lightbox.classList.add('is-open'));
  document.body.classList.add('is-locked');
}

function close() {
  if (!lightbox) return;
  lightbox.classList.remove('is-open');
  document.body.classList.remove('is-locked');
  window.setTimeout(() => {
    lightbox.hidden = true;
    if (lightboxImg) lightboxImg.src = '';
  }, 200);
}

function step(delta: number) {
  if (!visible.length) return;
  open((current + delta + visible.length) % visible.length);
}

items.forEach((item) =>
  item.addEventListener('click', () => {
    const index = visible.indexOf(item);
    if (index >= 0) open(index);
  }),
);

lightbox?.addEventListener('click', (event) => {
  if (event.target === lightbox) close();
});
document.querySelector('[data-lightbox-close]')?.addEventListener('click', close);
document.querySelector('[data-lightbox-prev]')?.addEventListener('click', () => step(-1));
document.querySelector('[data-lightbox-next]')?.addEventListener('click', () => step(1));

document.addEventListener('keydown', (event) => {
  if (!lightbox?.classList.contains('is-open')) return;
  if (event.key === 'Escape') close();
  if (event.key === 'ArrowLeft') step(-1);
  if (event.key === 'ArrowRight') step(1);
});

applyFilter(activeFilter);
