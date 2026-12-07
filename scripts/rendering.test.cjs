const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const serveTemplate = require('../lib/seo-template.cjs');
const { createSiteServer } = require('./serve-site.cjs');
const content = require('../lib/content-store.cjs');
const { load } = require('cheerio');

async function render(page, parameter, query, loadPost = async () => null) {
  const server = http.createServer((req, res) => Promise.resolve(serveTemplate(req, res, page, parameter, '', { loadPost })).catch(error => { res.statusCode = 500; res.end(error.message); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/${page}${query}`);
    return { status: response.status, html: await response.text() };
  } finally { await new Promise(resolve => server.close(resolve)); }
}

test('um artigo retirado do CMS e a rota sem slug não voltam pelo fallback estático', async () => {
  for (const query of ['', '?post=custo-cadeira-vazia']) {
    const result = await render('blog-post', 'post', query);
    assert.equal(result.status, 404);
    assert.ok(!result.html.includes('O Custo Invisível da Cadeira Vazia'));
  }
});

test('indústria e posição chegam completas no HTML, sem placeholders de carregamento', async () => {
  for (const [page, param, slug, text] of [
    ['industria-template', 'ind', 'tecnologia', 'Tecnologia'],
    ['posicao-template', 'pos', 'bancos-financeiros', 'Bancos'],
  ]) {
    const result = await render(page, param, `?${param}=${slug}`);
    assert.equal(result.status, 200);
    assert.ok(!result.html.includes('Carregando...'));
    assert.match(result.html, new RegExp(`<title>[^<]*${text}`));
    assert.ok(!result.html.includes(`id="${param}-roles"></div>`));
  }
});

test('post publicado no CMS é renderizado e HTML perigoso é removido', async () => {
  const result = await render('blog-post', 'post', '?post=publicado-no-cms&utm_source=teste', async () => ({
    slug: 'publicado-no-cms', title: 'Título do CMS', excerpt: 'Descrição do artigo', tag: 'Gestão',
    content_html: '<p>Conteúdo publicado</p><script>alert(1)</script><a href="javascript:alert(1)">link</a><img src="/assets/logos/favicon-square.png" onerror="alert(1)">',
    published_at: '2026-11-10T12:00:00Z', author_name: 'Equipe Recrutaê', read_time: '4 min de leitura',
  }));
  assert.equal(result.status, 200);
  assert.match(result.html, /<h1[^>]*>Título do CMS<\/h1>/);
  assert.match(result.html, /Conteúdo publicado/);
  assert.match(result.html, /rel="canonical" href="https:\/\/www.recrutae.com.br\/blog\/publicado-no-cms"/);
  assert.ok(!result.html.includes('javascript:alert'));
  assert.ok(!result.html.includes('onerror='));
  assert.ok(!result.html.includes('<script>alert(1)</script>'));
});

test('identificadores inexistentes e malformados retornam HTTP 404', async () => {
  for (const query of ['?post=nao-existe', '?post=constructor', '?post=%22%3E%3Cscript%3E']) {
    const result = await render('blog-post', 'post', query);
    assert.equal(result.status, 404);
  }
  assert.equal((await render('industria-template', 'ind', '?ind=nao-existe')).status, 404);
  assert.equal((await render('posicao-template', 'pos', '?pos=nao-existe')).status, 404);
});

test('links antigos redirecionam uma vez para a URL limpa e preservam atribuição', async t => {
  const slug = 'o-gargalo-da-contratacao';
  const postUrl = '/blog/' + slug;
  t.mock.method(content, 'loadPost', async requested => requested === slug ? {
    slug, title: 'Artigo publicado', content_html: '<p>Texto completo</p>' +
      '<a href="https://recrutae.com.br/people-analytics/">People analytics</a>' +
      '<a href="/blog-post?post=o-gargalo-da-contratacao#texto">Trecho</a>' +
      '<img src="assets/logos/favicon-square.png" alt="Logotipo">',
  } : null);
  const server = createSiteServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;

  try {
    for (const [from, to] of [
      ['/blog-post?post=' + slug, postUrl],
      ['/blog-post?post=' + slug + '&utm_source=teste', postUrl + '?utm_source=teste'],
      ['/' + slug + '/?utm_source=teste', postUrl + '?utm_source=teste'],
      [postUrl + '/', postUrl],
    ]) {
      const redirect = await fetch(base + from, { redirect: 'manual' });
      assert.equal(redirect.status, 308, from);
      assert.equal(redirect.headers.get('location'), to, from);
      await redirect.text();
    }
    const response = await fetch(base + postUrl + '?post=ignorado&utm_source=teste');
    assert.equal(response.status, 200);
    const $ = load(await response.text());
    assert.equal($('h1').text(), 'Artigo publicado');
    assert.equal($('link[rel=canonical]').attr('href'), 'https://www.recrutae.com.br' + postUrl);
    assert.equal($('.article-body a').first().attr('href'), '/blog/people-analytics');
    assert.equal($('.article-body a').last().attr('href'), postUrl + '#texto');
    assert.equal($('.article-body img').attr('src'), '/assets/logos/favicon-square.png');
    for (const missing of ['/blog/nao-publicado', '/blog-post', '/blog-post?post=%2Fausente']) {
      const notFound = await fetch(base + missing);
      assert.equal(notFound.status, 404, missing);
      assert.equal(notFound.headers.get('x-robots-tag'), 'noindex', missing);
      await notFound.text();
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
