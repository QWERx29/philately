/**
 * rehype 插件：给 Markdown 正文里以 `/` 开头的资源地址补上站点 base。
 *
 * 文章里的 `![](/images/cn2501.png)`、`[乙巳年](/post/CN-2025-01)` 都是按根路径写的，
 * 部署到 https://example.github.io/philately/ 这类子路径时，浏览器会去域名根目录找，
 * 结果全是 404。这个插件在构建时把它们改写成 `/philately/images/...`。
 *
 * @param {{ base?: string }} options
 */
const ATTRS = {
  img: ['src'],
  source: ['src'],
  video: ['src', 'poster'],
  audio: ['src'],
  a: ['href'],
};

export function rehypeBase(options = {}) {
  const base = options.base ?? '/';
  const prefix = base === '/' ? '/' : base.endsWith('/') ? base : `${base}/`;

  const rewrite = (value) => {
    if (typeof value !== 'string' || !value.startsWith('/')) return value;
    if (value.startsWith('//')) return value; // 协议相对地址，原样保留
    if (prefix !== '/' && value.startsWith(prefix)) return value; // 已经带过 base
    return `${prefix}${value.slice(1)}`;
  };

  const walk = (node) => {
    if (node.type === 'element' && node.properties) {
      const names = ATTRS[node.tagName];
      if (names) {
        for (const name of names) {
          if (name in node.properties) {
            node.properties[name] = rewrite(node.properties[name]);
          }
        }
      }
    }
    if (node.children) {
      for (const child of node.children) walk(child);
    }
  };

  return (tree) => {
    if (prefix === '/') return;
    walk(tree);
  };
}
