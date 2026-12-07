const { readFileSync } = require('node:fs');
const path = require('node:path');
const cheerio = require('cheerio');
const store = require('../lib/content-store.cjs');
const { isBlogSlug, blogPostPath } = require('../lib/blog-urls.cjs');

module.exports = async function renderBlog(req, res, loadPosts = store.loadPosts) {
  const $ = cheerio.load(readFileSync(path.join(process.cwd(), 'templates/blog.html'), 'utf8'));
  try {
    const posts = await loadPosts();
    for (const post of posts) {
      if (!isBlogSlug(post.slug) || typeof post.title !== 'string') continue;
      const row = $('<a class="blog-post-row in-view">').attr('href', blogPostPath(post.slug));
      if (/^(?:https:\/\/|\/?assets\/)[^\s]+$/.test(post.cover_image || '')) {
        const thumb = $('<div class="blog-post-thumb">');
        thumb.append($('<img>').attr({ src: post.cover_image, alt: '', loading: 'lazy', width: '225', height: '150', style: 'width:100%;height:100%;object-fit:cover' }));
        row.append(thumb);
      } else {
        row.css('grid-template-columns', 'minmax(0, 1fr) auto');
      }
      const date = new Date(post.published_at || '');
      const label = Number.isFinite(date.getTime()) ? date.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '';
      const meta = $('<div class="blog-post-meta">')
        .append($('<span class="blog-post-date">').text(label))
        .append($('<span class="blog-post-tag">').text(post.tag || 'Blog'));
      const body = $('<div class="blog-post-content">').append(meta)
        .append($('<h2 class="blog-post-title">').text(post.title))
        .append($('<p class="blog-post-preview">').text(post.excerpt || ''));
      $('.blog-post-list').append(row.append(body, $('<div class="blog-post-arrow" aria-hidden="true">').text('→')));
    }
    if ($('.blog-post-row').length) $('#blogArchiveMessage').remove();
    res.statusCode = 200;
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  } catch {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    res.setHeader('Cache-Control', 'no-store');
    $('#blogArchiveMessage').text('Não foi possível carregar os artigos agora. Tente novamente em instantes.');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end($.html());
};
