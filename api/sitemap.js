const { readFileSync } = require('node:fs');
const path = require('node:path');
const store = require('../lib/content-store.cjs');
const { isBlogSlug, blogPostPath } = require('../lib/blog-urls.cjs');

module.exports = async function sitemap(req, res, loadPosts = store.loadPosts) {
  try {
    const pages = readFileSync(path.join(process.cwd(), 'data/sitemap-pages.xml'), 'utf8');
    const posts = await loadPosts();
    const articles = new Set(posts.filter(post => isBlogSlug(post.slug)).map(post => blogPostPath(post.slug)));
    const entries = Array.from(articles, article => `  <url><loc>https://www.recrutae.com.br${article}</loc></url>\n`).join('');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
    res.end(pages.replace('</urlset>', entries + '</urlset>'));
  } catch {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    res.setHeader('Cache-Control', 'no-store');
    res.end('Sitemap temporariamente indisponível.');
  }
};
