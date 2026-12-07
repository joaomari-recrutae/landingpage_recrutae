const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createSiteServer } = require('./serve-site.cjs');
const content = require('../lib/content-store.cjs');
const server = createSiteServer();
let base;
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(resolve => server.close(resolve)));

const canonical = html => html.match(/<link rel="canonical" href="([^"]+)"/)[1];
const publicFiles = [
  ...fs.readdirSync(path.resolve(__dirname, '..')),
  ...fs.readdirSync(path.resolve(__dirname, '../templates')),
].filter(file => file.endsWith('.html') && !file.startsWith('painel-') && !['404.html', 'blog-post.html'].includes(file));

test('os arquivos respondem na raiz pública e o sitemap inclui artigos publicados por URL limpa', async t => {
  t.mock.method(content, 'loadPosts', async () => [
    { slug: 'artigo-publicado-recentemente' }, { slug: 'artigo-publicado-recentemente' }, { slug: '#inválido' },
  ]);
  for (const name of ['robots.txt', 'sitemap.xml', 'llms.txt']) {
    const response = await fetch(`${base}/${name}`);
    assert.equal(response.status, 200, name);
    const text = await response.text();
    if (name === 'robots.txt') assert.match(text, /Sitemap: https:\/\/www\.recrutae\.com\.br\/sitemap\.xml/);
    if (name === 'sitemap.xml') {
      const urls = [...text.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
      assert.match(response.headers.get('content-type'), /application\/xml/);
      assert.equal(urls.length, 38);
      assert.equal(urls.filter(url => new URL(url).pathname.startsWith('/blog/')).length, 1);
      assert.ok(urls.includes('https://www.recrutae.com.br/blog/artigo-publicado-recentemente'));
      assert.equal(new Set(urls).size, urls.length);
      for (const url of urls) {
        assert.equal(new URL(url).origin, 'https://www.recrutae.com.br');
        assert.ok(!url.includes('.html'), url);
        assert.ok(!url.includes('blog-post?'), url);
      }
    }
  }
});

test('páginas públicas entregam canonicals limpos no www e links internos sem .html', async () => {
  for (const file of publicFiles) {
    const pathname = file === 'index.html' ? '/' : file === 'industria-template.html' ? '/industria-template?ind=tecnologia' : file === 'posicao-template.html' ? '/posicao-template?pos=bancos-financeiros' : `/${file.slice(0, -5)}`;
    const response = await fetch(base + pathname);
    assert.equal(response.status, 200, pathname);
    const html = await response.text();
    const expected = `https://www.recrutae.com.br${pathname}`;
    assert.equal(canonical(html), expected, file);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      const url = new URL(href.replaceAll('&amp;', '&'), `https://www.recrutae.com.br${pathname}`);
      if (url.hostname.endsWith('recrutae.com.br')) assert.ok(!url.pathname.endsWith('.html'), `${file}: ${href}`);
    }
  }
});

for (const [route, expected] of [
  ['/industria-template?ind=tecnologia&utm_campaign=teste', 'https://www.recrutae.com.br/industria-template?ind=tecnologia'],
  ['/industria-template?ind=games', 'https://www.recrutae.com.br/industria-template?ind=games'],
  ['/posicao-template?pos=bancos-financeiros', 'https://www.recrutae.com.br/posicao-template?pos=bancos-financeiros'],
  ['/posicao-template?pos=recursos-humanos', 'https://www.recrutae.com.br/posicao-template?pos=recursos-humanos'],
]) {
  test(`canonical e URLs sociais já estão corretos no HTML sem JavaScript: ${route}`, async () => {
    const response = await fetch(base + route);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal(canonical(html), expected);
    for (const property of ['og:url', 'twitter:url']) {
      assert.equal(html.match(new RegExp(`<meta property="${property}" content="([^"]+)"`))[1], expected);
    }
    assert.equal([...html.matchAll(/<link rel="canonical"/g)].length, 1);
    assert.ok(!html.includes('<script>alert(1)</script>'));
  });
}
