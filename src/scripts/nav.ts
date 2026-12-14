// 页头交互：主题切换、移动端导航。

const root = document.documentElement;
const THEME_KEY = 'theme';

function applyTheme(theme: 'light' | 'dark') {
  root.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* 隐私模式忽略 */
  }
  const meta = document.querySelector<HTMLMetaElement>('meta[data-theme-color]');
  if (meta) meta.content = theme === 'dark' ? '#171512' : '#f4efe6';
  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', theme === 'dark' ? '切换到浅色' : '切换到深色');
  });
}

const themeButton = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
if (themeButton) {
  const current = root.dataset.theme === 'dark' ? 'dark' : 'light';
  themeButton.setAttribute('aria-label', current === 'dark' ? '切换到浅色' : '切换到深色');
  themeButton.addEventListener('click', () => {
    applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  });
}

const nav = document.getElementById('site-nav');
const navToggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');

function setNav(open: boolean) {
  if (!nav || !navToggle) return;
  nav.classList.toggle('is-open', open);
  navToggle.setAttribute('aria-expanded', String(open));
}

navToggle?.addEventListener('click', () => {
  setNav(!nav?.classList.contains('is-open'));
});

nav?.addEventListener('click', (event) => {
  if ((event.target as HTMLElement).closest('a')) setNav(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setNav(false);
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 860) setNav(false);
});
