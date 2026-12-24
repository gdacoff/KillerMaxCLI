import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DocsCache } from './cache.js';
import { htmlToMarkdown } from './reader.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const CACHE_TTL_MS = 86_400_000;
const AUTHORITATIVE_TLDS = ['docs.', 'developer.', 'dev.', 'learn.', 'api.'];

export class CamoufoxBrowser {
  constructor({ cacheDir = null, timeoutMs = 25000 } = {}) {
    this.timeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 25000;
    this.cache = new DocsCache({
      cacheDir: cacheDir || path.join(os.homedir(), '.killermax', 'cache', 'browser')
    });
    this.binaryPath = this.resolveBinaryPath();
    this.engineModule = null;
    this.engineResolved = false;
  }

  resolveBinaryPath() {
    const envPath = process.env.CAMOUFOX_BINARY;
    if (envPath) return envPath;
    try {
      const home = os.homedir();
      const officialBase = path.join(home, 'AppData', 'Local', 'camoufox', 'camoufox', 'Cache', 'browsers', 'official');
      if (fs.existsSync(officialBase)) {
        for (const sub of fs.readdirSync(officialBase)) {
          const exe = path.join(officialBase, sub, 'camoufox.exe');
          if (fs.existsSync(exe)) return exe;
        }
      }
    } catch {
      /* binary discovery is best-effort */
    }
    return null;
  }

  async loadEngine() {
    if (this.engineResolved) return this.engineModule;
    this.engineResolved = true;
    try {
      const mod = await import('camoufox');
      this.engineModule = mod?.Camoufox ? mod : mod?.default?.Camoufox ? mod.default : null;
    } catch {
      this.engineModule = null;
    }
    return this.engineModule;
  }

  isAvailable() {
    if (this.engineModule) return true;
    return this.cache.sizeBytesSync ? true : Boolean(this.binaryPath);
  }

  async getStatus() {
    const engine = this.engineModule || (await this.loadEngine());
    const stats = this.cache.stats();
    return {
      engine: 'camoufox',
      available: Boolean(engine) || Boolean(this.binaryPath),
      binaryPath: this.binaryPath || null,
      cacheCount: stats.count,
      cacheSize: stats.sizeBytes
    };
  }

  fetchBinary(onLog = () => {}) {
    return new Promise((resolve) => {
      try {
        const child = execFile(
          process.platform === 'win32' ? 'npx.cmd' : 'npx',
          ['camoufox', 'fetch'],
          { timeout: Math.max(this.timeoutMs, 300000), windowsHide: true },
          (error, stdout, stderr) => {
            if (stdout) onLog(stdout.toString().trim());
            if (stderr) onLog(stderr.toString().trim());
            if (error) {
              onLog(`camoufox fetch failed: ${error.message}`);
              return resolve(false);
            }
            this.binaryPath = this.resolveBinaryPath();
            resolve(true);
          }
        );
        child.on('error', (error) => resolve(false));
      } catch (error) {
        onLog(`camoufox fetch spawn error: ${error.message}`);
        resolve(false);
      }
    });
  }

  async fetchWithEngine(engine, url) {
    const launch = engine.Camoufox || engine.default?.Camoufox || engine;
    const browser = await launch({ headless: true });
    try {
      const page = await browser.newPage();
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.timeoutMs });
        return await page.content();
      } finally {
        try {
          await page.close();
        } catch {
          /* page already closed */
        }
      }
    } finally {
      try {
        await browser.close();
      } catch {
        /* browser already closed */
      }
    }
  }

  async fetchWithHttp(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchUrl(url, { timeoutMs = this.timeoutMs, useCache = true } = {}) {
    const normalized = String(url || '').trim();
    if (!/^https?:\/\//i.test(normalized)) throw new Error(`Unsupported URL: ${url}`);

    const cacheKey = `url:${normalized}`;
    if (useCache) {
      const cached = this.cache.get(cacheKey);
      if (cached) return cached;
    }

    const previousTimeout = this.timeoutMs;
    this.timeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : previousTimeout;
    try {
      const engine = await this.loadEngine();
      if (engine) {
        try {
          const html = await this.fetchWithEngine(engine, normalized);
          const markdown = htmlToMarkdown(html, { url: normalized });
          if (markdown) this.cache.set(cacheKey, markdown, CACHE_TTL_MS);
          return markdown;
        } catch {
          /* fall through to plain HTTP */
        }
      }

      const html = await this.fetchWithHttp(normalized);
      const markdown = htmlToMarkdown(html, { url: normalized });
      const prefixed = `<!-- fetched via http fallback: ${normalized} -->\n\n${markdown}`;
      if (markdown) this.cache.set(cacheKey, prefixed, CACHE_TTL_MS);
      return prefixed;
    } finally {
      this.timeoutMs = previousTimeout;
    }
  }

  resolveResultUrl(href) {
    if (!href) return '';
    if (href.startsWith('//duckduckgo.com/l/') || href.startsWith('/l/')) {
      const match = href.match(/[?&]uddg=([^&]+)/);
      if (match) {
        try {
          return decodeURIComponent(match[1]);
        } catch {
          return '';
        }
      }
      return '';
    }
    if (href.startsWith('//')) return `https:${href}`;
    return href;
  }

  parseSearchResults(html, maxResults) {
    const results = [];
    const pattern = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = pattern.exec(html)) !== null && results.length < maxResults) {
      const url = this.resolveResultUrl(match[1]);
      const title = htmlToMarkdown(match[2], { maxLength: 500 }).replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
      const snippet = htmlToMarkdown(match[3], { maxLength: 1000 }).replace(/\s+/g, ' ').trim();
      if (url && title) results.push({ title, url, snippet });
    }

    if (results.length > 0) return results;

    const loosePattern = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    while ((match = loosePattern.exec(html)) !== null && results.length < maxResults) {
      const url = this.resolveResultUrl(match[1]);
      const title = htmlToMarkdown(match[2], { maxLength: 500 }).replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
      if (url && title) results.push({ title, url, snippet: '' });
    }
    return results;
  }

  async search(query, { maxResults = 5 } = {}) {
    const term = String(query || '').trim();
    if (!term) return [];
    const limit = Math.max(1, Math.min(Number(maxResults) || 5, 25));
    const target = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(term)}`;
    const cacheKey = `search:${term}:${limit}`;

    const cached = this.cache.get(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed.slice(0, limit);
      } catch {
        /* corrupt cache entry, refetch */
      }
    }

    const html = await this.fetchWithHttp(target);
    const results = this.parseSearchResults(html, limit);
    if (results.length > 0) this.cache.set(cacheKey, JSON.stringify(results), CACHE_TTL_MS);
    return results;
  }

  pickAuthoritativeUrl(results) {
    if (!results || results.length === 0) return null;
    const scored = results.map((result, index) => {
      let score = 0;
      let host = '';
      try {
        host = new URL(result.url).hostname.replace(/^www\./, '');
      } catch {
        return { result, score: -1, index, host };
      }
      if (AUTHORITATIVE_TLDS.some((prefix) => host.startsWith(prefix))) score += 10;
      if (/\.(org|dev|io)$/.test(host)) score += 2;
      if (/docs|reference|guide|api/i.test(result.title)) score += 3;
      score += Math.max(0, 5 - index);
      return { result, score, index, host };
    });
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    return scored[0]?.score >= 0 ? scored[0].result : results[0];
  }

  async getDocs(query, { maxResults = 3 } = {}) {
    const term = String(query || '').trim();
    if (!term) return '';
    const limit = Math.max(1, Math.min(Number(maxResults) || 3, 10));

    const results = await this.search(`${term} documentation`, { maxResults: limit });
    const best = this.pickAuthoritativeUrl(results);
    if (!best) return `No documentation found for: ${term}`;

    const content = await this.fetchUrl(best.url);
    const others = results
      .filter((result) => result.url !== best.url)
      .slice(0, limit - 1)
      .map((result) => `- [${result.title}](${result.url})`)
      .join('\n');

    const header = `## Documentation: ${best.title}\n\nSource: ${best.url}\n`;
    return others ? `${header}\n${content}\n\n### Related\n${others}` : `${header}\n${content}`;
  }
}

let singleton = null;

export function getCamoufoxBrowser(options = {}) {
  if (!singleton) singleton = new CamoufoxBrowser(options);
  return singleton;
}
