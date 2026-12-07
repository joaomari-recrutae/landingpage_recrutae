const archive = require('../data/wordpress-recovery.json');

const legacySlugs = new Map(archive.articles.map(article => [
  new URL(article.source).pathname.replace(/\/$/, ''),
  article.slug,
]));

const isBlogSlug = value => typeof value === 'string' && value.length <= 160 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const blogPostPath = slug => `/blog/${slug}`;
const isLegacyArticlePath = path => /^\/(?:templates\/)?blog-post(?:\.html)?\/?$/.test(path);

function legacyArticleTarget(url) {
  const slug = isLegacyArticlePath(url.pathname)
    ? url.searchParams.get('post')
    : legacySlugs.get(url.pathname.replace(/\/$/, ''));
  if (!isBlogSlug(slug)) return;

  const query = new URLSearchParams(url.search);
  query.delete('post');
  return blogPostPath(slug) + (query.size ? `?${query}` : '') + url.hash;
}

function articleLink(href) {
  if (!href || href.startsWith('#') || href.startsWith('?')) return href;
  let url;
  try { url = new URL(href, 'https://www.recrutae.com.br/'); }
  catch { return href; }
  if (!['https:', 'http:'].includes(url.protocol) || !['www.recrutae.com.br', 'recrutae.com.br'].includes(url.hostname)) return href;
  return legacyArticleTarget(url) || url.pathname + url.search + url.hash;
}

module.exports = { isBlogSlug, blogPostPath, isLegacyArticlePath, legacyArticleTarget, articleLink };
