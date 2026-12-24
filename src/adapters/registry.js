import { AntigravityAdapter } from './antigravity.adapter.js';
import { OpencodeAdapter as OpenCodeAdapter } from './opencode.adapter.js';
import { ClaudeAdapter } from './claude.adapter.js';
import { CursorAdapter } from './cursor.adapter.js';
import { CodexAdapter } from './codex.adapter.js';
import { CopilotAdapter } from './copilot.adapter.js';
import { KimiAdapter } from './kimi.adapter.js';

export class AdapterRegistry {
  constructor(adapters = []) {
    this._adapters = new Map();
    for (const adapter of adapters) {
      this.register(adapter);
    }
  }

  register(adapter, key = null) {
    if (!adapter || typeof adapter.run !== 'function') {
      throw new TypeError('Adapter must expose a run() method');
    }
    const primary = key || adapter.name || adapter.tool;
    if (!primary || typeof primary !== 'string') {
      throw new TypeError('Adapter must have a string "name" or an explicit registry key');
    }
    this._adapters.set(primary.toLowerCase(), adapter);
    if (!key && adapter.tool && adapter.tool !== primary) {
      this._adapters.set(adapter.tool.toLowerCase(), adapter);
    }
    return this;
  }

  get(tool) {
    if (!tool || typeof tool !== 'string') return null;
    return this._adapters.get(tool.toLowerCase()) || null;
  }

  has(tool) {
    if (!tool || typeof tool !== 'string') return false;
    return this._adapters.has(tool.toLowerCase());
  }

  list() {
    return Array.from(new Set(this._adapters.values()));
  }

  async checkAll() {
    const results = [];
    const seen = new Set();

    for (const adapter of this.list()) {
      const tool = adapter.name || adapter.tool;
      if (!tool || seen.has(tool)) continue;
      seen.add(tool);

      let installed = true;
      let error = null;
      try {
        installed = typeof adapter.isAvailable === 'function'
          ? Boolean(await adapter.isAvailable())
          : true;
      } catch (err) {
        installed = false;
        error = err?.message ?? String(err);
      }

      results.push({
        tool,
        binary: adapter.binary ?? adapter.command ?? null,
        installed,
        ...(error ? { error } : {}),
      });
    }

    return results;
  }
}

const defaultRegistry = new AdapterRegistry([
  new AntigravityAdapter(),
  new OpenCodeAdapter(),
  new ClaudeAdapter(),
  new CursorAdapter(),
  new CodexAdapter(),
  new CopilotAdapter(),
  new KimiAdapter(),
]);

// Aliases
defaultRegistry.register(defaultRegistry.get('opencode'), 'oc');
defaultRegistry.register(defaultRegistry.get('claude'), 'claude-code');
defaultRegistry.register(defaultRegistry.get('cursor'), 'agent');
defaultRegistry.register(defaultRegistry.get('cursor'), 'cursor-agent');
defaultRegistry.register(defaultRegistry.get('copilot'), 'github-copilot');
defaultRegistry.register(defaultRegistry.get('kimi'), 'kimi-code');

export default defaultRegistry;
