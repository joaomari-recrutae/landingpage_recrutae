const serveTemplate = require('../lib/seo-template.cjs');
const { isBlogSlug, isLegacyArticlePath, legacyArticleTarget } = require('../lib/blog-urls.cjs');

module.exports = (req, res) => {
  const url = new URL(req.url, 'https://www.recrutae.com.br');
  const cleanPath = /^\/blog\/([^/]+)\/?$/.exec(url.pathname);
  const slug = cleanPath?.[1] || url.searchParams.get('pathSlug');

  if (!isLegacyArticlePath(url.pathname) && isBlogSlug(slug)) {
    if (cleanPath && url.pathname.endsWith('/')) {
      res.statusCode = 308;
      res.setHeader('Location', url.pathname.slice(0, -1) + url.search);
      return res.end();
    }
    return serveTemplate(req, res, 'blog-post', 'post', '', { slug });
  }

  const legacyUrl = url.pathname === '/api/blog-post' ? new URL('/blog-post' + url.search, url.origin) : url;
  const target = legacyArticleTarget(legacyUrl);
  if (!target) return serveTemplate.notFound(res);
  res.statusCode = 308;
  res.setHeader('Location', target);
  return res.end();
};
