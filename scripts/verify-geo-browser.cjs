const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.SITE_URL || 'http://127.0.0.1:4173';

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Keep analytics and browser-side requests isolated from production writes.
    await page.route('**/*.supabase.co/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const titles = { post: new Set(), ind: new Set(), pos: new Set() };
    const sitemap = await fetch(base + '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    const urls = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(match => new URL(match[1]));
    for (const url of urls) {
      const response = await page.goto(base + url.pathname + url.search);
      assert.equal(response.status(), 200, url.href);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), url.href);
      const heading = (await page.locator('h1').innerText()).trim();
      assert.ok(heading && !/não encontrad/i.test(heading), url.href);
      for (const key of Object.keys(titles)) {
        if (key === 'post' ? url.pathname.startsWith('/blog/') : url.searchParams.has(key)) titles[key].add(heading);
      }
    }
    assert.equal(titles.post.size, urls.filter(url => url.pathname.startsWith('/blog/')).length, 'All listed articles render distinct content');
    assert.equal(titles.ind.size, 14, 'All fourteen industries render distinct content');
    assert.equal(titles.pos.size, 14, 'All fourteen positions render distinct content');
    assert.deepEqual(errors, []);
    const plain = await browser.newContext({ javaScriptEnabled: false });
    const raw = await plain.newPage();
    for (const route of ['/blog', '/industria-template?ind=tecnologia', '/posicao-template?pos=vendas']) {
      await raw.goto(base + route);
      assert.equal(await raw.locator('link[rel="canonical"]').getAttribute('href'), 'https://www.recrutae.com.br' + route);
    }
    await plain.close();
    console.log(`PASS: ${urls.length} sitemap pages render, with distinct titles, canonical metadata and no runtime errors.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
