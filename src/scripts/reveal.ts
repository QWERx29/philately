// 滚动进入视口时淡入。给需要动效的区块加 class="reveal" 即可。

const targets = document.querySelectorAll<HTMLElement>('.reveal');

if (!targets.length) {
  // 无目标时什么也不做
} else if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  targets.forEach((el) => el.classList.add('is-in'));
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
  );
  targets.forEach((el) => observer.observe(el));
}

export {};
