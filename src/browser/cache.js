import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_TTL_MS = 86_400_000;

export class DocsCache {
  constructor({ cacheDir = null } = {}) {
    this.cacheDir = cacheDir || path.join(os.homedir(), '.killermax', 'cache', 'docs');
  }

  hashKey(key) {
    return crypto.createHash('sha256').update(String(key)).digest('hex');
  }

  filePath(key) {
    return path.join(this.cacheDir, `${this.hashKey(key)}.json`);
  }

  ensureDir() {
    try {
      fs.mkdirSync(this.cacheDir, { recursive: true });
      return true;
    } catch {
      return false;
    }
  }

  readEntry(key) {
    try {
      const raw = fs.readFileSync(this.filePath(key), 'utf8');
      const entry = JSON.parse(raw);
      if (!entry || typeof entry !== 'object' || typeof entry.data !== 'string') return null;
      if (typeof entry.timestamp !== 'number' || typeof entry.ttl !== 'number') return null;
      if (!(entry.ttl > 0)) return null;
      if (Date.now() - entry.timestamp > entry.ttl) return null;
      return entry;
    } catch {
      return null;
    }
  }

  get(key) {
    const entry = this.readEntry(key);
    return entry ? entry.data : null;
  }

  set(key, data, ttlMs = DEFAULT_TTL_MS) {
    if (typeof data !== 'string') return false;
    if (Number.isFinite(ttlMs) && ttlMs <= 0) {
      this.delete(key);
      return true;
    }
    if (!this.ensureDir()) return false;
    const entry = {
      timestamp: Date.now(),
      ttl: Number.isFinite(ttlMs) ? ttlMs : DEFAULT_TTL_MS,
      data
    };
    const target = this.filePath(key);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(entry), 'utf8');
      fs.renameSync(tmp, target);
      return true;
    } catch {
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* temp cleanup is best-effort */
      }
      return false;
    }
  }

  delete(key) {
    try {
      fs.rmSync(this.filePath(key), { force: true });
      return true;
    } catch {
      return false;
    }
  }

  has(key) {
    return this.readEntry(key) !== null;
  }

  clear() {
    try {
      if (!fs.existsSync(this.cacheDir)) return 0;
      let removed = 0;
      for (const name of fs.readdirSync(this.cacheDir)) {
        if (!name.endsWith('.json')) continue;
        try {
          fs.rmSync(path.join(this.cacheDir, name), { force: true });
          removed += 1;
        } catch {
          /* skip locked or unreadable entries */
        }
      }
      return removed;
    } catch {
      return 0;
    }
  }

  stats() {
    const result = { count: 0, sizeBytes: 0 };
    try {
      if (!fs.existsSync(this.cacheDir)) return result;
      for (const name of fs.readdirSync(this.cacheDir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const stat = fs.statSync(path.join(this.cacheDir, name));
          result.count += 1;
          result.sizeBytes += stat.size;
        } catch {
          /* skip unreadable entries */
        }
      }
    } catch {
      return result;
    }
    return result;
  }
}
