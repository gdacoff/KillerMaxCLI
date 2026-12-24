import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.png':'image/png', '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.gif':'image/gif', '.webp':'image/webp',
  '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf', '.ico':'image/x-icon',
  '.webm':'video/webm', '.mp4':'video/mp4', '.wasm':'application/wasm',
};

// Resolve ES modules and root-relative assets without opening a listening port
// or letting an audited page make requests to other services.
export async function auditWebPage(root) {
  const file = ['dist/index.html','index.html','desktop/dist/index.html']
    .map(name => path.resolve(root, name)).find(name => fs.existsSync(name));
  if (!file) throw new Error('В проекте нет index.html или готовой сборки интерфейса.');
  const folder = fs.realpathSync(path.dirname(file));
  const origin = 'http://audit.localhost';
  const browser = await chromium.launch({headless:true, ...(process.platform==='win32' ? {channel:'msedge'} : {})});
  try {
    const page = await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'});
    const consoleErrors = [], layoutIssues = [], broken = new Set(), blocked = new Set();
    await page.context().route('**/*',async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== 'GET') {
        blocked.add(url.origin);
        return route.abort();
      }
      try {
        const name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
        const full = fs.realpathSync(path.resolve(folder,name));
        const relative = path.relative(folder,full);
        const type = types[path.extname(full).toLowerCase()];
        if (!type || relative.startsWith('..') || path.isAbsolute(relative) ||
            relative.split(path.sep).some(segment => segment.startsWith('.') || segment === 'node_modules')) {
          return route.fulfill({status:403,body:''});
        }
        return await route.fulfill({path:full,contentType:type});
      } catch {
        return route.fulfill({status:404,body:''});
      }
    });
    page.on('pageerror', err => consoleErrors.push(err.message));
    page.on('console', msg => {if (msg.type()==='error') consoleErrors.push(msg.text());});
    let domCount = 0;
    for (const width of [1366,390]) {
      await page.setViewportSize({width,height:844});
      await page.goto(origin+'/', {timeout:15000});
      const data = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        return {
          count:document.querySelectorAll('*').length,
          overflow:document.documentElement.scrollWidth > innerWidth + 1,
          broken:[...document.images].filter(img=>img.complete && !img.naturalWidth).map(img=>img.getAttribute('src')?.slice(0,200)),
        };
      });
      domCount = Math.max(domCount,data.count);
      if (data.overflow) layoutIssues.push('Горизонтальная прокрутка при ширине ' + width + ' px');
      for (const image of data.broken) broken.add(image);
    }
    const errors = [...new Set([...consoleErrors,...layoutIssues,...broken])].slice(0,50);
    return {domCount,hasOverflow:!!layoutIssues.length,brokenImages:[...broken],blockedOrigins:[...blocked],
      score:Math.max(0,100-10*errors.length),consoleErrors:[...new Set(consoleErrors)].slice(0,50),layoutIssues,
      errors,passed:!errors.length};
  } finally { await browser.close(); }
}

