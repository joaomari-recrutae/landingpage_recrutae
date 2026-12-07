/* Usage: node scripts/verify-geo-deployment.cjs https://www.recrutae.com.br
   Protected preview: add --preview (uses the authenticated Vercel CLI). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { load } = require('cheerio');
const archive = require('../data/wordpress-recovery.json');
const originals = new Map(archive.articles.map(article => [article.slug, article]));
const normalize = text => text.replace(/\s+/g, ' ').trim();
const base = (process.argv[2] || 'https://www.recrutae.com.br').replace(/\/$/, '');
const headers = {};
if (process.argv.includes('--preview')) {
  const vercel = path.join(process.env.APPDATA, 'npm/node_modules/vercel/dist/index.js');
  const raw = execFileSync(process.execPath, [vercel, 'api', '/v9/projects/prj_zp4KT2CNDnBbRiOexJWiHMxgCf47', '--scope', 'recrutae', '--raw'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const project = JSON.parse(raw);
  const secret = Object.keys(project.protectionBypass || {})[0];
  assert.ok(secret, 'Authenticated preview access must be available');
  headers['x-vercel-protection-bypass'] = secret;
}
const request = url => fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(20000) });
const canonical = html => html.match(/<link rel="canonical" href="([^"]+)"/)[1].replaceAll('&amp;', '&');

(async () => {
  for (const name of ['robots.txt', 'llms.txt']) {
    const response = await request(`${base}/${name}`);
    assert.equal(response.status, 200, name);
    // Git on Windows can use CRLF while Vercel's Linux checkout uses LF.
    const published = (await response.text()).replaceAll('\r\n', '\n');
    const supplied = fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8').replaceAll('\r\n', '\n');
    assert.equal(published, supplied, `${name}: published content`);
  }
  const sitemap = await request(`${base}/sitemap.xml`);
  assert.equal(sitemap.status, 200, 'sitemap.xml');
  assert.match(sitemap.headers.get('content-type'), /^application\/xml/);
  const urls = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  assert.equal(new Set(urls).size, urls.length, 'Duplicate sitemap entries');
  const listedPosts = new Set(urls.map(url => new URL(url)).filter(url => url.pathname.startsWith('/blog/')).map(url => url.pathname));
  assert.ok(listedPosts.size >= archive.articles.length, 'Published articles in sitemap');
  assert.ok(urls.every(url => !url.includes('/blog-post?')), 'Sitemap uses clean article paths');
  let checked = 0;
  async function worker() {
    while (urls.length) {
      const expected = urls.shift();
      const url = new URL(expected);
      const response = await request(base + url.pathname + url.search);
      assert.equal(response.status, 200, expected);
      if (!process.argv.includes('--preview')) assert.ok(!/noindex/i.test(response.headers.get('x-robots-tag') || ''), expected);
      const html = await response.text();
      assert.equal(canonical(html), expected, expected);
      const data = html.match(/<script type="application\/ld\+json" id="recrutae-structured-data">([\s\S]*?)<\/script>/);
      assert.ok(data, `Structured data missing: ${expected}`);
      const schema = JSON.parse(data[1]);
      assert.ok(schema['@graph'].some(item => item['@type'] === 'WebPage' && item.url === expected));
      if (url.search || url.pathname.startsWith('/blog/')) {
        assert.ok(!/<h1[^>]*>\s*Carregando/i.test(html), `Content must be rendered on the server: ${expected}`);
        if (url.pathname.startsWith('/blog/')) {
          const article = schema['@graph'].find(item => item['@type'] === 'Article' && item.headline);
          assert.ok(article, expected);
          const recovered = originals.get(url.pathname.slice('/blog/'.length));
          if (recovered) {
            assert.equal(article.headline, recovered.title, expected);
            assert.equal(article.datePublished, recovered.publishedAt.slice(0, 10), expected);
            if (recovered.author) assert.equal(article.author.name, recovered.author, expected);
            const $ = load(html);
            assert.equal(createHash('sha256').update(normalize($('.article-body').text())).digest('hex'), recovered.textSha256, expected);
          }
        }
      }
      const socialUrls = [...html.matchAll(/<meta property="(?:og:url|twitter:url)" content="([^"]+)"/g)];
      assert.ok(socialUrls.length > 0, `Social URL missing: ${expected}`);
      for (const [, value] of socialUrls) assert.equal(value.replaceAll('&amp;', '&'), expected, `Social URL: ${expected}`);
      for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
        const target = new URL(href.replaceAll('&amp;', '&'), expected);
        if (target.origin === url.origin) assert.ok(!target.pathname.endsWith('.html'), `${expected}: ${href}`);
      }
      checked++;
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const [legacy, expected] of [
    ['/blog.html', '/blog'],
    ['/blog-post?post=o-gargalo-da-contratacao', '/blog/o-gargalo-da-contratacao'],
    ['/blog-post?post=o-gargalo-da-contratacao&utm_source=teste', '/blog/o-gargalo-da-contratacao?utm_source=teste'],
    ['/blog-post.html?post=o-gargalo-da-contratacao', '/blog-post?post=o-gargalo-da-contratacao'],
    ['/industria-template.html?ind=games', '/industria-template?ind=games'],
    ['/posicao-template.html?pos=vendas', '/posicao-template?pos=vendas'],
    ['/templates/blog-post?post=o-gargalo-da-contratacao', '/blog-post?post=o-gargalo-da-contratacao'],
    ['/templates/blog-post.html?post=o-gargalo-da-contratacao', '/templates/blog-post?post=o-gargalo-da-contratacao'],
    ['/blog/o-gargalo-da-contratacao/', '/blog/o-gargalo-da-contratacao'],
  ]) {
    const response = await request(base + legacy);
    assert.equal(response.status, 308, legacy);
    assert.equal(response.headers.get('location'), expected, legacy);
  }
  const blog = load(await (await request(base + '/blog')).text());
  const listed = new Set(blog('.blog-post-row').map((_, element) => blog(element).attr('href')).get());
  assert.equal(blog('.page-hero-sub').text(), 'Conteúdo sobre recrutamento e seleção para empresas que querem contratar melhor: processo seletivo, triagem, tecnologia e estratégia de RH.');
  assert.deepEqual([...listed].sort(), [...listedPosts].sort(), 'Blog links match published article URLs in sitemap');
  for (const original of archive.articles) assert.ok(listed.has(`/blog/${original.slug}`), original.slug);
  await Promise.all(archive.articles.map(async original => {
    const former = new URL(original.source);
    const response = await request(base + former.pathname);
    assert.equal(response.status, 308, former.pathname);
    assert.equal(response.headers.get('location'), new URL(original.canonical).pathname + new URL(original.canonical).search, former.pathname);
  }));
  const admin = await request(`${base}/admin-login`);
  assert.equal(admin.status, 200, 'Existing admin alias');
  for (const route of ['/blog/artigo-inexistente', '/blog-post', '/nao-encontrado', '/uma/pasta/profunda/nao-encontrada', '/industria-template?ind=nao-existe', '/posicao-template?pos=nao-existe']) {
    const response = await request(base + route);
    assert.equal(response.status, 404, route);
    assert.ok((await response.text()).includes('Essa página faltou à entrevista.'), route);
  }
  for (const route of ['/fonts.css', '/analytics.js', '/assets/fonts/bricolage-grotesque-latin.woff2', '/assets/fonts/dm-sans-latin.woff2']) assert.equal((await request(base + route)).status, 200, route);
  const terms = load(await (await request(base + '/condicoes-gerais-de-contratacao')).text());
  assert.deepEqual(terms('[data-source-paragraph]').map((_, element) => normalize(terms(element).text())).get(), require('../data/contract-terms.json').paragraphs.map(normalize));
  assert.equal(terms('#copyTermsLink, #termsShareUrl').length, 0);
  assert.equal(terms('.terms-hero button, .terms-hero a').length, 0);
  const pdfPath = terms('#downloadTerms').attr('href');
  assert.equal(pdfPath, '/assets/documentos/condicoes-gerais-de-contratacao.pdf');
  const pdf = await request(base + pdfPath);
  assert.equal(pdf.status, 200, 'Download PDF');
  assert.match(pdf.headers.get('content-type'), /^application\/pdf/);
  assert.deepEqual(Buffer.from(await pdf.arrayBuffer()), fs.readFileSync(path.resolve(__dirname, '..' + pdfPath)), 'Published PDF matches the verified original');
  console.log(`PASS ${base}: ${checked} URLs verified; ${archive.articles.length} restored WordPress articles match their archived text, dates, author, index and redirects; admin and contract download respond.`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
